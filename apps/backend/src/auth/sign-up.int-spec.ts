import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { createTestApp } from '../../test/create-test-app.js';
import {
  ORIGIN,
  PASSWORD,
  sessionCookie,
  signUpBody,
  uniqueEmail,
} from '../../test/auth-helpers.js';

describe('POST /api/auth/sign-up/email (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUp = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates the user and signs them in', async () => {
    const body = signUpBody({ email: uniqueEmail('anna') });

    const res = await signUp(body).expect(200);

    expect(sessionCookie(res)).toBeDefined();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user).toMatchObject({ name: 'Анна', email: body.email });
    const session = await request(app.getHttpServer())
      .get('/api/auth/get-session')
      .set('Cookie', sessionCookie(res)!.split(';')[0]!)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(session.body.user).toMatchObject({ id: user.id, name: 'Анна', email: body.email });
  });

  it('stores the email in lower case', async () => {
    const local = uniqueEmail('Anna.Smith').replace('@example.com', '@Example.COM');

    await signUp(signUpBody({ email: local })).expect(200);

    const user = await prisma.user.findUnique({ where: { email: local.toLowerCase() } });
    expect(user).not.toBeNull();
  });

  it('rejects an email that is taken, ignoring case', async () => {
    const email = uniqueEmail('taken');
    await signUp(signUpBody({ email })).expect(200);

    const res = await signUp(signUpBody({ email: email.toUpperCase() })).expect(422);

    expect(res.body.code).toBe('USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL');
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it.each([
    ['a password of 7 characters', { password: 'a'.repeat(7) }],
    ['a password of 129 characters', { password: 'a'.repeat(129) }],
    ['a name of spaces only', { name: '     ' }],
    ['a name of 65 characters', { name: 'a'.repeat(65) }],
    ['an invalid email', { email: 'anna@' }],
    ['an unknown time zone', { timezone: 'Mars/Olympus' }],
  ])('rejects %s and creates no user', async (_title, override) => {
    const body = signUpBody(override);

    const res = await signUp(body);

    expect(res.status).toBe(400);
    expect(sessionCookie(res)).toBeUndefined();
    expect(await prisma.user.count({ where: { email: body.email } })).toBe(0);
  });

  it('reports the password length error codes', async () => {
    const short = await signUp(signUpBody({ password: 'a'.repeat(7) }));
    const long = await signUp(signUpBody({ password: 'a'.repeat(129) }));

    expect(short.body.code).toBe('PASSWORD_TOO_SHORT');
    expect(long.body.code).toBe('PASSWORD_TOO_LONG');
  });

  it('reports the name error code', async () => {
    const blank = await signUp(signUpBody({ name: '     ' }));
    const long = await signUp(signUpBody({ name: 'a'.repeat(65) }));

    expect(blank.body.code).toBe('INVALID_NAME');
    expect(long.body.code).toBe('INVALID_NAME');
  });

  it('accepts a name of 64 characters and trims spaces around the name', async () => {
    const email = uniqueEmail('trim');

    await signUp(signUpBody({ email, name: `  ${'a'.repeat(64)}  ` })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.name).toBe('a'.repeat(64));
  });

  it('fills the profile with the time zone from the request and default locale and theme', async () => {
    const email = uniqueEmail('profile');

    await signUp(signUpBody({ email, timezone: 'Europe/Moscow' })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ timezone: 'Europe/Moscow', locale: 'ru', theme: 'system' });
  });

  it('takes the locale from the request', async () => {
    const email = uniqueEmail('locale');

    await signUp(signUpBody({ email, locale: 'en' })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.locale).toBe('en');
  });

  it('rejects an unknown locale and creates no user', async () => {
    const body = signUpBody({ locale: 'de' });

    const res = await signUp(body);

    expect(res.status).toBe(400);
    expect(sessionCookie(res)).toBeUndefined();
    expect(await prisma.user.count({ where: { email: body.email } })).toBe(0);
  });

  it('ignores the theme sent by the client', async () => {
    const email = uniqueEmail('input');

    await signUp(signUpBody({ email, theme: 'dark' })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ locale: 'ru', theme: 'system' });
  });

  it('creates only the user, a credential account and a session', async () => {
    // There is no organizations table yet, so "no organization" means nothing else is created for the user.
    const email = uniqueEmail('only');

    await signUp(signUpBody({ email })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { accounts: true, sessions: true },
    });
    expect(user.accounts).toHaveLength(1);
    expect(user.sessions).toHaveLength(1);
  });

  it('stores the password as an argon2id hash in the account only', async () => {
    const email = uniqueEmail('hash');

    await signUp(signUpBody({ email })).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const account = await prisma.account.findFirstOrThrow({ where: { userId: user.id } });
    expect(account.providerId).toBe('credential');
    expect(account.password).toMatch(/^\$argon2id\$/);
    expect(account.password).not.toContain(PASSWORD);
    expect(JSON.stringify(user)).not.toContain(PASSWORD);
    expect(Object.keys(user)).not.toContain('password');
  });
});
