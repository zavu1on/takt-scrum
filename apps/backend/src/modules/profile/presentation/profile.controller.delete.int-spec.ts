import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema } from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ORIGIN,
  PASSWORD,
  setCookies,
  signUpBody,
  uniqueEmail,
} from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import {
  aGithubProfile,
  githubOAuth,
  newAgent,
  runGithubFlow,
} from '../../../../test/github-oauth.js';
import { PrismaService } from '../../../prisma/prisma.service.js';

const HOUR_MS = 60 * 60 * 1000;

const removeAs = (agent: ReturnType<typeof newAgent>, body: unknown) =>
  agent
    .delete('/api/me')
    .set('Origin', ORIGIN)
    .send(body as object);

describe('DELETE /api/me (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const http = () => request(app.getHttpServer());
  const signUp = async () => {
    const body = signUpBody();
    const res = await http()
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(body)
      .expect(200);
    return { cookie: setCookies(res), email: body.email };
  };
  const signIn = async (email: string) => {
    const res = await http()
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(200);
    return setCookies(res);
  };
  const remove = (cookie: string[], body: unknown) =>
    http()
      .delete('/api/me')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send(body as object);
  const stored = (email: string) => prisma.user.findUniqueOrThrow({ where: { email } });

  /** A user who signed up with GitHub has no password. */
  const signUpWithGithub = async (email: string) => {
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    const agent = newAgent(app);
    await runGithubFlow(agent, '/api/auth/sign-in/social', {
      requestSignUp: true,
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });
    return agent;
  };

  beforeAll(async () => {
    githubOAuth.listen();
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
    githubOAuth.close();
  });

  describe('with a password', () => {
    it('deletes the account, ends both sessions and clears the cookie', async () => {
      const { cookie: first, email } = await signUp();
      const second = await signIn(email);

      const res = await remove(first, { password: PASSWORD }).expect(204);

      const cleared = setCookies(res).find((cookie) => cookie.includes('session_token='));
      expect(cleared).toMatch(/^[^=]+session_token=;/);
      expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
      const user = await stored(email);
      expect(user.deletedAt).not.toBeNull();
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
      await http().get('/api/me').set('Cookie', first).expect(401);
      await http().get('/api/me').set('Cookie', second).expect(401);
    });

    it('keeps the email taken after the deletion', async () => {
      const { cookie, email } = await signUp();
      await remove(cookie, { password: PASSWORD }).expect(204);

      const res = await http()
        .post('/api/auth/sign-up/email')
        .set('Origin', ORIGIN)
        .send(signUpBody({ email }));

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL');
    });

    it('rejects a wrong password and keeps the account', async () => {
      const { cookie, email } = await signUp();

      const res = await remove(cookie, { password: 'wrong-horse-1' }).expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('DELETION_PASSWORD_INVALID');
      expect((await stored(email)).deletedAt).toBeNull();
      await http().get('/api/me').set('Cookie', cookie).expect(200);
    });

    it('rejects an email as the proof and keeps the account', async () => {
      const { cookie, email } = await signUp();

      const res = await remove(cookie, { email }).expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('DELETION_PASSWORD_INVALID');
      expect((await stored(email)).deletedAt).toBeNull();
    });

    it('rejects a body that has both fields', async () => {
      const { cookie, email } = await signUp();

      await remove(cookie, { password: PASSWORD, email }).expect(400);

      expect((await stored(email)).deletedAt).toBeNull();
    });
  });

  describe('without a password', () => {
    it('deletes the account when the email matches without case and the session is fresh', async () => {
      const email = uniqueEmail('boris');
      const agent = await signUpWithGithub(email);

      await removeAs(agent, { email: email.toUpperCase() }).expect(204);

      expect((await stored(email)).deletedAt).not.toBeNull();
    });

    it("rejects another user's email", async () => {
      const email = uniqueEmail('boris');
      const agent = await signUpWithGithub(email);

      const res = await removeAs(agent, { email: 'anna@example.com' }).expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('DELETION_EMAIL_MISMATCH');
      expect((await stored(email)).deletedAt).toBeNull();
    });

    it('asks to sign in again when the session is older than 24 hours', async () => {
      const email = uniqueEmail('boris');
      const agent = await signUpWithGithub(email);
      const user = await stored(email);
      await prisma.session.updateMany({
        where: { userId: user.id },
        data: { createdAt: new Date(Date.now() - 25 * HOUR_MS) },
      });

      const res = await removeAs(agent, { email }).expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('DELETION_REAUTH_REQUIRED');
      expect((await stored(email)).deletedAt).toBeNull();
    });
  });

  it('answers 401 without a session', async () => {
    const res = await http().delete('/api/me').set('Origin', ORIGIN).send({ password: PASSWORD });

    expect(res.status).toBe(401);
  });
});
