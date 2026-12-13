import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ORIGIN, PASSWORD, setCookies, signUpBody, uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import type { RecordingMailQueue } from '../mail/testing/recording-mail-queue.js';

const NEW_PASSWORD = 'new-horse-battery';

describe('password reset (integration)', () => {
  let app: INestApplication;
  let mailQueue: RecordingMailQueue;
  let prisma: PrismaService;
  let ipCounter = 0;

  /** Every call gets its own IP, so the recovery limiter of one test does not affect another. */
  const freshIp = () => `10.1.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

  const requestReset = (email: string, ip = freshIp()) =>
    request(app.getHttpServer())
      .post('/api/auth/request-password-reset')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip)
      .send({ email });
  const resetPassword = (token: string, newPassword: string) =>
    request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .set('Origin', ORIGIN)
      .send({ token, newPassword });
  const signIn = (email: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', freshIp())
      .send({ email, password });
  const me = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/me').set('Cookie', cookie);

  const signUpUser = async (prefix = 'anna') => {
    const email = uniqueEmail(prefix);
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody({ email }))
      .expect(200);
    return { email, cookie: setCookies(res) };
  };

  it('writes the reset mail in English for a user with the locale en', async () => {
    const email = uniqueEmail('english');
    await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody({ email, locale: 'en' }))
      .expect(200);

    await requestReset(email).expect(200);

    expect(mailQueue.lastTo(email)?.render().subject).toBe('Reset your Takt password');
  });

  /** A user who registered through GitHub: a `github` account and no password. */
  const githubUser = async () => {
    const email = uniqueEmail('boris');
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        email,
        name: 'Борис',
        emailVerified: true,
        timezone: 'Europe/Moscow',
        accounts: { create: { id: randomUUID(), providerId: 'github', accountId: `gh-${id}` } },
      },
    });
    return { email, id };
  };
  const tokenFrom = (email: string) => {
    const url = mailQueue.lastTo(email)!.url;
    expect(url).toMatch(/^http:\/\/localhost:3000\/reset\/[^/?]+$/);
    return url.slice(url.lastIndexOf('/') + 1);
  };

  beforeAll(async () => {
    app = await createTestApp();
    mailQueue = app.get(MailQueue) as RecordingMailQueue;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('request', () => {
    it('queues a mail with a /reset/<token> link for an email in any letter case', async () => {
      const { email } = await signUpUser();

      await requestReset(email.toUpperCase()).expect(200);

      const message = mailQueue.lastTo(email);
      expect(message?.type).toBe('reset-password');
      expect(tokenFrom(email)).not.toBe('');
    });

    it('answers an unknown email like a known one and queues no mail', async () => {
      const { email } = await signUpUser();
      const known = await requestReset(email).expect(200);
      mailQueue.clear();

      const unknown = await requestReset('nobody@example.com').expect(200);

      expect(unknown.body).toEqual(known.body);
      expect(mailQueue.messages).toEqual([]);
    });

    it('queues a mail for a user without a password', async () => {
      const { email } = await githubUser();

      await requestReset(email).expect(200);

      expect(mailQueue.lastTo(email)?.type).toBe('reset-password');
    });

    it('issues a token that lives for one hour', async () => {
      const { email, id } = await githubUser();
      const before = Date.now();

      await requestReset(email).expect(200);

      const row = await prisma.verification.findFirstOrThrow({ where: { value: id } });
      const ttl = row.expiresAt.getTime() - before;
      expect(ttl).toBeGreaterThan(59 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(61 * 60 * 1000);
    });
  });

  describe('reset', () => {
    it('signs in with the new password, rejects the old one and ends both earlier sessions', async () => {
      const { email, cookie: first } = await signUpUser();
      const second = setCookies(await signIn(email, PASSWORD).expect(200));
      await requestReset(email).expect(200);

      await resetPassword(tokenFrom(email), NEW_PASSWORD).expect(200);

      expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
      expect((await signIn(email, PASSWORD)).status).toBe(401);
      expect((await me(first)).status).toBe(401);
      expect((await me(second)).status).toBe(401);
    });

    it('rejects a reused link with INVALID_TOKEN and keeps the password', async () => {
      const { email } = await signUpUser();
      await requestReset(email).expect(200);
      const token = tokenFrom(email);
      await resetPassword(token, NEW_PASSWORD).expect(200);

      const res = await resetPassword(token, 'another-password-1');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TOKEN');
      await signIn(email, NEW_PASSWORD).expect(200);
    });

    it('rejects an expired link with INVALID_TOKEN and keeps the password', async () => {
      const { email } = await signUpUser();
      await requestReset(email).expect(200);
      await prisma.verification.updateMany({
        where: { value: (await prisma.user.findUniqueOrThrow({ where: { email } })).id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const res = await resetPassword(tokenFrom(email), NEW_PASSWORD);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_TOKEN');
      await signIn(email, PASSWORD).expect(200);
    });

    it('rejects a 7-character password and keeps the link usable', async () => {
      const { email } = await signUpUser();
      await requestReset(email).expect(200);
      const token = tokenFrom(email);

      const res = await resetPassword(token, '1234567');

      expect(res.status).toBe(400);
      await signIn(email, PASSWORD).expect(200);
      await resetPassword(token, NEW_PASSWORD).expect(200);
    });

    it('creates a password for a user who came from GitHub and keeps the github account', async () => {
      const { email, id } = await githubUser();
      await requestReset(email).expect(200);

      await resetPassword(tokenFrom(email), NEW_PASSWORD).expect(200);

      await signIn(email, NEW_PASSWORD).expect(200);
      const providers = (await prisma.account.findMany({ where: { userId: id } })).map(
        (account) => account.providerId,
      );
      expect(providers.toSorted()).toEqual(['credential', 'github']);
    });
  });

  describe('request limit', () => {
    it('blocks the sixth request for one email from one IP with 429 and Retry-After, and queues no mail', async () => {
      const { email } = await signUpUser();
      const ip = freshIp();
      for (let i = 0; i < 5; i++) await requestReset(email, ip).expect(200);
      mailQueue.clear();

      const res = await requestReset(email, ip);

      expect(res.status).toBe(429);
      expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(mailQueue.messages).toEqual([]);
    });

    it('does not block another email from the same IP', async () => {
      const anna = await signUpUser('anna');
      const boris = await signUpUser('boris');
      const ip = freshIp();
      for (let i = 0; i < 6; i++) await requestReset(anna.email, ip);

      await requestReset(boris.email, ip).expect(200);

      expect(mailQueue.lastTo(boris.email)?.type).toBe('reset-password');
    });
  });
});
