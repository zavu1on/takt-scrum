import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ORIGIN, setCookies, signUpBody, uniqueEmail } from '../../test/auth-helpers.js';
import { AUTH } from './auth.constants.js';
import type { Auth } from './create-auth.js';
import { createTestApp } from '../../test/create-test-app.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import type { RecordingMailQueue } from '../mail/testing/recording-mail-queue.js';

const CALLBACK_URL = '/onboarding';

const linkOf = (url: string) => {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
};

describe('email change (integration)', () => {
  let app: INestApplication;
  let mailQueue: RecordingMailQueue;
  let prisma: PrismaService;

  const signUp = async (email: string) =>
    setCookies(
      await request(app.getHttpServer())
        .post('/api/auth/sign-up/email')
        .set('Origin', ORIGIN)
        .send(signUpBody({ email }))
        .expect(200),
    );
  const verifyEmail = async (email: string) => {
    await prisma.user.update({ where: { email }, data: { emailVerified: true } });
  };
  const changeEmail = (cookie: string[], newEmail: string) =>
    request(app.getHttpServer())
      .post('/api/auth/change-email')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ newEmail, callbackURL: CALLBACK_URL });
  const me = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/me').set('Cookie', cookie);
  const userByEmail = (email: string) => prisma.user.findUnique({ where: { email } });

  beforeAll(async () => {
    app = await createTestApp();
    mailQueue = app.get(MailQueue) as RecordingMailQueue;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('unverified email', () => {
    it('keeps the email until the link is followed, then confirms the new one', async () => {
      const email = uniqueEmail('anna');
      const newEmail = uniqueEmail('anna.new');
      const cookie = await signUp(email);
      mailQueue.clear();

      await changeEmail(cookie, newEmail).expect(200);

      const message = mailQueue.lastTo(newEmail);
      expect(message?.type).toBe('verify-email');
      expect(mailQueue.lastTo(email)).toBeUndefined();
      expect((await me(cookie)).body.email).toBe(email);

      await request(app.getHttpServer()).get(linkOf(message!.url)).set('Cookie', cookie);

      const user = await userByEmail(newEmail);
      expect(user?.emailVerified).toBe(true);
      expect(await userByEmail(email)).toBeNull();
      expect((await me(cookie)).body.email).toBe(newEmail);
    });

    it('answers the same for a taken address, sends no mail and keeps the email', async () => {
      const email = uniqueEmail('anna');
      const taken = uniqueEmail('boris');
      const cookie = await signUp(email);
      await signUp(taken);
      const free = await changeEmail(cookie, uniqueEmail('anna.new'));
      mailQueue.clear();

      const res = await changeEmail(cookie, taken);

      expect(res.status).toBe(free.status);
      expect(res.body).toEqual(free.body);
      expect(mailQueue.messages).toEqual([]);
      expect((await me(cookie)).body.email).toBe(email);
    });
  });

  describe('verified email', () => {
    it('asks the old address first, then the new one, and changes the email after the second link', async () => {
      const email = uniqueEmail('anna');
      const newEmail = uniqueEmail('anna.new');
      const cookie = await signUp(email);
      await verifyEmail(email);
      mailQueue.clear();

      await changeEmail(cookie, newEmail).expect(200);

      const first = mailQueue.lastTo(email);
      expect(first?.type).toBe('confirm-email-change');
      expect(mailQueue.lastTo(newEmail)).toBeUndefined();

      await request(app.getHttpServer()).get(linkOf(first!.url)).set('Cookie', cookie);

      const second = mailQueue.lastTo(newEmail);
      expect(second?.type).toBe('verify-email');
      expect((await me(cookie)).body.email).toBe(email);

      await request(app.getHttpServer()).get(linkOf(second!.url)).set('Cookie', cookie);

      const user = await userByEmail(newEmail);
      expect(user?.emailVerified).toBe(true);
      expect((await me(cookie)).body.email).toBe(newEmail);
    });

    it('keeps the email when the link to the old address is not followed', async () => {
      const email = uniqueEmail('anna');
      const newEmail = uniqueEmail('anna.new');
      const cookie = await signUp(email);
      await verifyEmail(email);
      mailQueue.clear();

      await changeEmail(cookie, newEmail).expect(200);

      expect((await me(cookie)).body.email).toBe(email);
      expect(await userByEmail(newEmail)).toBeNull();
      expect(mailQueue.lastTo(newEmail)).toBeUndefined();
    });
  });

  describe('email update outside the verification link', () => {
    it('does not mark the new email as verified', async () => {
      // This is what an OAuth sign-in with `overrideUserInfoOnSignIn` does.
      const email = uniqueEmail('anna');
      const newEmail = uniqueEmail('anna.github');
      await signUp(email);
      const user = await userByEmail(email);
      const context = await app.get<Auth>(AUTH).$context;

      await context.internalAdapter.updateUser(user!.id, { email: newEmail });

      expect((await userByEmail(newEmail))?.emailVerified).toBe(false);
    });
  });
});
