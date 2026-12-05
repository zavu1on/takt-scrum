import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ORIGIN,
  PASSWORD,
  sessionCookie,
  signUpBody,
  uniqueEmail,
} from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import {
  aGithubProfile,
  githubOAuth,
  newAgent,
  runGithubFlow,
  type GithubProfile,
} from '../../test/github-oauth.js';
import { PrismaService } from '../prisma/prisma.service.js';

const linkGithub = (agent: ReturnType<typeof newAgent>) =>
  runGithubFlow(agent, '/api/auth/link-social', {
    callbackURL: '/onboarding',
    errorCallbackURL: '/onboarding',
  });

const githubAs = (profile: GithubProfile, email: string, verified: boolean) =>
  githubOAuth.set(profile, [{ email, primary: true, verified }]);

describe('GitHub account linking (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  /** Registers a user by email and password through the API. The email stays unverified. */
  const signUpWithPassword = async (email: string) => {
    const agent = newAgent(app);
    await agent
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody({ email }))
      .expect(200);
    return agent;
  };

  const verifyEmail = (email: string) =>
    prisma.user.update({ where: { email }, data: { emailVerified: true } });

  /** The login page flow: no `requestSignUp`. */
  const signInWithGithub = (agent = newAgent(app)) =>
    runGithubFlow(agent, '/api/auth/sign-in/social', {
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/login',
    });

  const githubAccountsOf = (email: string) =>
    prisma.account.findMany({ where: { providerId: 'github', user: { email } } });

  beforeAll(async () => {
    githubOAuth.listen();
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
    githubOAuth.close();
  });

  describe('implicit linking at sign-in', () => {
    it('links GitHub when both emails are confirmed and keeps the password working', async () => {
      const email = uniqueEmail('anna');
      await signUpWithPassword(email);
      await verifyEmail(email);
      githubAs(aGithubProfile(), email, true);

      const { callback } = await signInWithGithub();

      expect(callback.headers.location).toBe('/onboarding');
      expect(sessionCookie(callback)).toBeDefined();
      const accounts = await prisma.account.findMany({ where: { user: { email } } });
      expect(accounts.map((a) => a.providerId).toSorted()).toEqual(['credential', 'github']);
      await newAgent(app)
        .post('/api/auth/sign-in/email')
        .set('Origin', ORIGIN)
        .send({ email, password: PASSWORD })
        .expect(200);
    });

    it('refuses to link when the email is not confirmed in Takt', async () => {
      const email = uniqueEmail('anna');
      await signUpWithPassword(email);
      githubAs(aGithubProfile(), email, true);

      const { callback } = await signInWithGithub();

      expect(callback.headers.location).toContain('/login?error=account_not_linked');
      expect(sessionCookie(callback)).toBeUndefined();
      expect(await githubAccountsOf(email)).toHaveLength(0);
    });

    it('refuses to link when GitHub does not confirm the email', async () => {
      const email = uniqueEmail('anna');
      await signUpWithPassword(email);
      await verifyEmail(email);
      githubAs(aGithubProfile(), email, false);

      const { callback } = await signInWithGithub();

      expect(callback.headers.location).toContain('/login?error=account_not_linked');
      expect(sessionCookie(callback)).toBeUndefined();
      expect(await githubAccountsOf(email)).toHaveLength(0);
    });
  });

  describe('explicit linking from a session', () => {
    it('links GitHub with another email without changing the Takt email', async () => {
      const email = uniqueEmail('anna');
      const workEmail = uniqueEmail('anna.work');
      const agent = await signUpWithPassword(email);
      githubAs(aGithubProfile(), workEmail, true);

      const { callback } = await linkGithub(agent);

      expect(callback.headers.location).toBe('/onboarding');
      expect(await githubAccountsOf(email)).toHaveLength(1);
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.email).toBe(email);
      const signIn = await signInWithGithub();
      expect(signIn.callback.headers.location).toBe('/onboarding');
      const session = await newAgent(app)
        .get('/api/auth/get-session')
        .set('Cookie', sessionCookie(signIn.callback)!.split(';')[0]!);
      expect(session.body.user.id).toBe(user.id);
    });

    it('refuses to link when GitHub does not confirm its email', async () => {
      const email = uniqueEmail('anna');
      const agent = await signUpWithPassword(email);
      githubAs(aGithubProfile(), uniqueEmail('anna.work'), false);

      const { callback } = await linkGithub(agent);

      expect(callback.headers.location).toContain('/onboarding?error=');
      expect(await githubAccountsOf(email)).toHaveLength(0);
    });

    it('refuses to link a GitHub account that belongs to another user', async () => {
      const profile = aGithubProfile();
      const borisEmail = uniqueEmail('boris');
      githubAs(profile, borisEmail, true);
      await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
        requestSignUp: true,
        errorCallbackURL: '/signup',
      });
      const email = uniqueEmail('anna');
      const agent = await signUpWithPassword(email);

      const { callback } = await linkGithub(agent);

      expect(callback.headers.location).toContain(
        '/onboarding?error=account_already_linked_to_different_user',
      );
      expect(await githubAccountsOf(email)).toHaveLength(0);
      expect(await githubAccountsOf(borisEmail)).toHaveLength(1);
    });
  });
});
