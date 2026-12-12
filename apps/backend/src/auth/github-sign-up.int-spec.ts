import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/create-test-app.js';
import { sessionCookie, uniqueEmail } from '../../test/auth-helpers.js';
import { aGithubProfile, githubOAuth, newAgent, runGithubFlow } from '../../test/github-oauth.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailQueue } from '../mail/application/ports/mail-queue.js';
import type { RecordingMailQueue } from '../mail/testing/recording-mail-queue.js';

describe('GitHub sign-up (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUpWithGithub = (timezone = 'Europe/Moscow', locale?: string) =>
    runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      requestSignUp: true,
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: '/signup',
      additionalData: { timezone, ...(locale === undefined ? {} : { locale }) },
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

  it('creates a verified user from the GitHub profile and signs them in', async () => {
    const email = uniqueEmail('Boris');
    const profile = aGithubProfile({ name: 'Борис', email: null });
    githubOAuth.set(profile, [{ email, primary: true, verified: true }]);

    const { callback } = await signUpWithGithub('Europe/Moscow', 'en');

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/onboarding');
    expect(sessionCookie(callback)).toBeDefined();
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: email.toLowerCase() },
      include: { accounts: true },
    });
    expect(user).toMatchObject({
      name: 'Борис',
      emailVerified: true,
      avatarUrl: profile.avatar_url,
      timezone: 'Europe/Moscow',
      locale: 'en',
      theme: 'system',
    });
    expect(user.accounts.map((a) => a.providerId)).toEqual(['github']);
    expect(user.accounts[0]!.password).toBeNull();
    const mailQueue = app.get(MailQueue) as RecordingMailQueue;
    expect(mailQueue.lastTo(user.email)).toBeUndefined();
  });

  it('sends a new user to the root address when the sign-up asks for it', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);

    const { callback } = await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      requestSignUp: true,
      callbackURL: '/',
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/');
    expect(sessionCookie(callback)).toBeDefined();
    expect(await prisma.user.count({ where: { email: email.toLowerCase() } })).toBe(1);
  });

  it('sends a new user back to the invitation page after sign-up from it', async () => {
    const email = uniqueEmail('boris');
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);
    const invitePath = '/invite/abc123-token_value';

    const { callback } = await runGithubFlow(newAgent(app), '/api/auth/sign-in/social', {
      requestSignUp: true,
      callbackURL: invitePath,
      errorCallbackURL: '/signup',
      additionalData: { timezone: 'Europe/Moscow' },
    });

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe(invitePath);
    expect(sessionCookie(callback)).toBeDefined();
  });

  it('uses the GitHub login as the name when the profile has no name', async () => {
    const email = uniqueEmail();
    githubOAuth.set(aGithubProfile({ name: '', login: 'boris-dev' }), [
      { email, primary: true, verified: true },
    ]);

    await signUpWithGithub();

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.name).toBe('boris-dev');
  });

  it('cuts a long GitHub name to the first 64 characters', async () => {
    const email = uniqueEmail();
    const longName = Array.from({ length: 80 }, (_, i) => String.fromCharCode(97 + (i % 26))).join(
      '',
    );
    githubOAuth.set(aGithubProfile({ name: longName }), [{ email, primary: true, verified: true }]);

    await signUpWithGithub();

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.name).toBe(longName.slice(0, 64));
  });

  it('falls back to UTC when the browser sends an unknown timezone', async () => {
    const email = uniqueEmail();
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);

    await signUpWithGithub('Mars/Olympus');

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.timezone).toBe('UTC');
  });

  it.each([
    ['an unknown', 'de'],
    ['an empty', ''],
    ['no', undefined],
  ])('falls back to ru when the browser sends %s locale', async (_title, locale) => {
    const email = uniqueEmail();
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: true }]);

    await signUpWithGithub('Europe/Moscow', locale);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.locale).toBe('ru');
  });

  it('refuses to sign up when GitHub does not confirm the email', async () => {
    const email = uniqueEmail();
    githubOAuth.set(aGithubProfile(), [{ email, primary: true, verified: false }]);

    const { callback } = await signUpWithGithub();

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toContain('/signup?error=email_not_verified');
    expect(sessionCookie(callback)).toBeUndefined();
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('refuses to sign up when GitHub returns no email', async () => {
    const profile = aGithubProfile({ email: null });
    githubOAuth.set(profile, []);

    const { callback } = await signUpWithGithub();

    expect(callback.headers.location).toContain('/signup?error=email_not_found');
    expect(sessionCookie(callback)).toBeUndefined();
    expect(
      await prisma.account.findFirst({
        where: { providerId: 'github', accountId: String(profile.id) },
      }),
    ).toBeNull();
  });

  it('stores the GitHub access token encrypted', async () => {
    const email = uniqueEmail();
    githubOAuth.set(
      aGithubProfile(),
      [{ email, primary: true, verified: true }],
      'gho_plain_token',
    );

    await signUpWithGithub();

    const account = await prisma.account.findFirstOrThrow({
      where: { providerId: 'github', user: { email } },
    });
    expect(account.accessToken).toBeTruthy();
    expect(account.accessToken).not.toBe('gho_plain_token');
  });
});
