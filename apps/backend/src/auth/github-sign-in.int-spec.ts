import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/create-test-app.js';
import { sessionCookie, uniqueEmail } from '../../test/auth-helpers.js';
import { aGithubProfile, githubOAuth, newAgent, runGithubFlow } from '../../test/github-oauth.js';
import { PrismaService } from '../prisma/prisma.service.js';

const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

describe('GitHub sign-in (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUpWithGithub = () =>
    runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      requestSignUp: true,
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });

  /** The login page sends no `requestSignUp`. */
  const signInWithGithub = () =>
    runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/login',
    });

  beforeAll(async () => {
    githubOAuth.listen();
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
    githubOAuth.close();
  });

  it('signs in a linked account with a 30-day cookie and sends it to onboarding', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    await signUpWithGithub();

    const { callback } = await signInWithGithub();

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/onboarding');
    expect(sessionCookie(callback)).toContain(`Max-Age=${THIRTY_DAYS_SECONDS}`);
  });

  it('sends a linked account to the root address with a 30-day cookie', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    await signUpWithGithub();

    const { callback } = await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      callbackURL: '/',
      errorCallbackURL: '/login',
    });

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/');
    expect(sessionCookie(callback)).toContain(`Max-Age=${THIRTY_DAYS_SECONDS}`);
  });

  it('signs in instead of creating a second user when the same account signs up again', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    await signUpWithGithub();

    const { callback } = await signUpWithGithub();

    expect(sessionCookie(callback)).toBeDefined();
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(2);
  });

  it('does not create a user for an unknown account on the login page', async () => {
    const email = uniqueEmail('stranger');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);

    const { callback } = await signInWithGithub();

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toContain('/login?error=signup_disabled');
    expect(sessionCookie(callback)).toBeUndefined();
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
});
