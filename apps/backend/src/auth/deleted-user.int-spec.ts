import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ORIGIN,
  PASSWORD,
  sessionCookie,
  signUpBody,
  uniqueEmail,
} from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { aGithubProfile, githubOAuth, newAgent, runGithubFlow } from '../../test/github-oauth.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import type { RecordingMailQueue } from '../mail/testing/recording-mail-queue.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('deleted user (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailQueue: RecordingMailQueue;
  let ipCounter = 0;

  /** Every call gets its own IP, so the limiters of one test do not affect another. */
  const freshIp = () => `10.2.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post(path)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', freshIp())
      .send(body);
  const markDeleted = (email: string) =>
    prisma.user.update({ where: { email }, data: { deletedAt: new Date() } });
  const signUpWithPassword = async () => {
    const body = signUpBody();
    await post('/api/auth/sign-up/email', body).expect(200);
    return body.email;
  };

  beforeAll(async () => {
    githubOAuth.listen();
    app = await createTestApp();
    prisma = app.get(PrismaService);
    mailQueue = app.get<RecordingMailQueue>(MailQueue);
  });

  afterAll(async () => {
    await app.close();
    githubOAuth.close();
  });

  it('answers a password sign-in like a wrong password and sets no cookie', async () => {
    const email = await signUpWithPassword();
    const wrong = await post('/api/auth/sign-in/email', { email, password: 'wrong-horse-1' });
    await markDeleted(email);

    const res = await post('/api/auth/sign-in/email', { email, password: PASSWORD });

    expect(res.status).toBe(wrong.status);
    expect(res.body.code).toBe('INVALID_EMAIL_OR_PASSWORD');
    expect(res.body).toEqual(wrong.body);
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('does not create a session at GitHub sign-in and returns to the login page with an error', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      requestSignUp: true,
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });
    const user = await markDeleted(email);
    await prisma.session.deleteMany({ where: { userId: user.id } });

    const { callback } = await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/login',
    });

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toContain('/login?error=');
    expect(sessionCookie(callback)).toBeUndefined();
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('answers a recovery request like an unknown email and sends no mail', async () => {
    const email = await signUpWithPassword();
    const unknown = await post('/api/auth/request-password-reset', {
      email: uniqueEmail('nobody'),
    });
    await markDeleted(email);
    mailQueue.clear();

    const res = await post('/api/auth/request-password-reset', { email });

    expect(res.status).toBe(unknown.status);
    expect(res.body).toEqual(unknown.body);
    expect(mailQueue.lastTo(email)).toBeUndefined();
  });

  it('sends no verification mail to a deleted user', async () => {
    const email = await signUpWithPassword();
    await markDeleted(email);
    mailQueue.clear();

    await post('/api/auth/send-verification-email', { email });

    expect(mailQueue.lastTo(email)).toBeUndefined();
  });
});
