import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ORIGIN, setCookies, signUpBody, uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import type { RecordingMailQueue } from '../mail/testing/recording-mail-queue.js';

const CALLBACK_URL = '/onboarding?emailVerified=true';

describe('email verification (integration)', () => {
  let app: INestApplication;
  let mailQueue: RecordingMailQueue;

  const signUp = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body);

  const registered = async () => {
    const email = uniqueEmail('verification');
    await signUp(signUpBody({ email, callbackURL: CALLBACK_URL })).expect(200);
    const url = new URL(mailQueue.lastTo(email)!.url);
    return { email, link: url.pathname + url.search };
  };
  const isVerified = async (email: string) =>
    (await app.get(PrismaService).user.findUniqueOrThrow({ where: { email } })).emailVerified;

  const signedUp = async () => {
    const email = uniqueEmail('verification');
    const res = await signUp(signUpBody({ email })).expect(200);
    mailQueue.clear();
    return { email, cookie: setCookies(res) };
  };
  const resend = (email: string, cookie: string[]) =>
    request(app.getHttpServer())
      .post('/api/auth/send-verification-email')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ email, callbackURL: CALLBACK_URL });

  beforeAll(async () => {
    app = await createTestApp();
    mailQueue = app.get(MailQueue) as RecordingMailQueue;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('sign-up', () => {
    it('writes the verification mail in English for a user with the locale en', async () => {
      const email = uniqueEmail('verification');

      await signUp(signUpBody({ email, locale: 'en' })).expect(200);

      expect(mailQueue.lastTo(email)?.render().subject).toBe('Confirm your email in Takt');
    });

    it('writes the verification mail in Russian when the sign-up has no locale', async () => {
      const email = uniqueEmail('verification');

      await signUp(signUpBody({ email })).expect(200);

      expect(mailQueue.lastTo(email)?.render().subject).toBe('Подтвердите email в Takt');
    });

    it('queues a verification mail and leaves the email unverified', async () => {
      const email = uniqueEmail('verification');
      const res = await signUp(signUpBody({ email, callbackURL: CALLBACK_URL })).expect(200);
      const cookie = res.headers['set-cookie'] as unknown as string[];

      const message = mailQueue.lastTo(email);
      expect(message?.type).toBe('verify-email');
      expect(message?.url).toContain('/api/auth/verify-email?token=');

      const me = await request(app.getHttpServer())
        .get('/api/me')
        .set('Cookie', cookie)
        .expect(200);
      expect(me.body.emailVerified).toBe(false);
    });
  });

  describe('verification link', () => {
    it('verifies the email and redirects to onboarding with the success flag', async () => {
      const { email, link } = await registered();

      const res = await request(app.getHttpServer()).get(link);

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(CALLBACK_URL);
      expect(await isVerified(email)).toBe(true);
    });

    it('does not sign in a browser that has no session', async () => {
      const { email, link } = await registered();

      const res = await request(app.getHttpServer()).get(link);

      expect(await isVerified(email)).toBe(true);
      expect(setCookies(res)).toEqual([]);
    });

    it('redirects with an error and keeps the email unverified after 24 hours', async () => {
      const { email, link } = await registered();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);

      const res = await request(app.getHttpServer()).get(link);

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain(`${CALLBACK_URL}&error=`);
      expect(await isVerified(email)).toBe(false);
    });

    it('changes no user for a token the system did not issue', async () => {
      const { email } = await registered();
      // Only the users of this file: other files verify users in the same database at the same time.
      const verifiedCount = () =>
        app
          .get(PrismaService)
          .user.count({ where: { emailVerified: true, email: { startsWith: 'verification.' } } });
      const before = await verifiedCount();

      const res = await request(app.getHttpServer()).get(
        `/api/auth/verify-email?token=forged.token.value&callbackURL=${encodeURIComponent(CALLBACK_URL)}`,
      );

      expect(res.headers.location).toContain('error=');
      expect(await isVerified(email)).toBe(false);
      expect(await verifiedCount()).toBe(before);
    });
  });

  describe('resend', () => {
    it('queues a new mail for an unverified email', async () => {
      const { email, cookie } = await signedUp();

      await resend(email, cookie).expect(200);

      expect(mailQueue.lastTo(email)?.type).toBe('verify-email');
    });

    it('rejects a verified email with EMAIL_ALREADY_VERIFIED and queues nothing', async () => {
      const { email, cookie } = await signedUp();
      await app.get(PrismaService).user.update({ where: { email }, data: { emailVerified: true } });

      const res = await resend(email, cookie);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('EMAIL_ALREADY_VERIFIED');
      expect(mailQueue.messages).toEqual([]);
    });

    it('blocks the sixth request with 429 and Retry-After and queues no mail', async () => {
      const { email, cookie } = await signedUp();
      for (let i = 0; i < 5; i++) await resend(email, cookie).expect(200);
      mailQueue.clear();

      const res = await resend(email, cookie);

      expect(res.status).toBe(429);
      expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(mailQueue.messages).toEqual([]);
    });
  });
});
