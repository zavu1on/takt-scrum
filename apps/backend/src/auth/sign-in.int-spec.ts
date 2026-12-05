import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DAY_SECONDS,
  ORIGIN,
  PASSWORD,
  sessionCookie,
  setCookies,
  signUpBody,
  uniqueEmail,
} from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { PrismaService } from '../prisma/prisma.service.js';

const THIRTY_DAYS = 30 * DAY_SECONDS;

function attribute(cookie: string, name: string) {
  return cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.toLowerCase().startsWith(`${name.toLowerCase()}`));
}

describe('POST /api/auth/sign-in/email (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUp = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body);
  const signIn = (body: Record<string, unknown>, origin = ORIGIN) =>
    request(app.getHttpServer()).post('/api/auth/sign-in/email').set('Origin', origin).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('signs in with an email in any letter case and returns a session cookie for that user', async () => {
    const email = uniqueEmail('anna');
    await signUp(signUpBody({ email })).expect(200);

    const res = await signIn({ email: email.toUpperCase(), password: PASSWORD }).expect(200);

    const cookie = sessionCookie(res);
    expect(cookie).toBeDefined();
    const session = await request(app.getHttpServer())
      .get('/api/auth/get-session')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie!.split(';')[0]!)
      .expect(200);
    expect(session.body.user).toMatchObject({ email, name: 'Анна' });
  });

  it('answers a wrong password and an unknown email the same way and sets no cookie', async () => {
    const email = uniqueEmail('known');
    await signUp(signUpBody({ email })).expect(200);

    const wrongPassword = await signIn({ email, password: 'wrong-password-1' });
    const unknownEmail = await signIn({ email: uniqueEmail('nobody'), password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(wrongPassword.body.code).toBe('INVALID_EMAIL_OR_PASSWORD');
    expect(unknownEmail.body.code).toBe(wrongPassword.body.code);
    expect(setCookies(wrongPassword)).toEqual([]);
    expect(setCookies(unknownEmail)).toEqual([]);
  });

  it('sets an HttpOnly, SameSite=Lax cookie on / without Secure and without the __Secure- prefix outside production', async () => {
    const email = uniqueEmail('cookie');
    await signUp(signUpBody({ email })).expect(200);

    const cookie = sessionCookie(await signIn({ email, password: PASSWORD }).expect(200))!;

    expect(cookie.startsWith('__Secure-')).toBe(false);
    expect(attribute(cookie, 'HttpOnly')).toBeDefined();
    expect(attribute(cookie, 'SameSite')?.toLowerCase()).toBe('samesite=lax');
    expect(attribute(cookie, 'Path')).toBe('Path=/');
    expect(attribute(cookie, 'Secure')).toBeUndefined();
  });

  it('keeps the session for 30 days when rememberMe is true', async () => {
    const email = uniqueEmail('remember');
    await signUp(signUpBody({ email })).expect(200);

    const res = await signIn({ email, password: PASSWORD, rememberMe: true }).expect(200);

    expect(attribute(sessionCookie(res)!, 'Max-Age')).toBe(`Max-Age=${THIRTY_DAYS}`);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const sessions = await prisma.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const secondsLeft = (sessions[0]!.expiresAt.getTime() - Date.now()) / 1000;
    expect(secondsLeft).toBeGreaterThan(THIRTY_DAYS - 60);
    expect(secondsLeft).toBeLessThanOrEqual(THIRTY_DAYS);
  });

  it('makes a session cookie and a 24 hour session when rememberMe is false', async () => {
    const email = uniqueEmail('forget');
    await signUp(signUpBody({ email })).expect(200);

    const res = await signIn({ email, password: PASSWORD, rememberMe: false }).expect(200);

    const cookie = sessionCookie(res)!;
    expect(attribute(cookie, 'Max-Age')).toBeUndefined();
    expect(attribute(cookie, 'Expires')).toBeUndefined();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const sessions = await prisma.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const secondsLeft = (sessions[0]!.expiresAt.getTime() - Date.now()) / 1000;
    expect(secondsLeft).toBeGreaterThan(DAY_SECONDS - 60);
    expect(secondsLeft).toBeLessThanOrEqual(DAY_SECONDS);
  });

  it('remembers the session after sign-up', async () => {
    const res = await signUp(signUpBody()).expect(200);

    expect(attribute(sessionCookie(res)!, 'Max-Age')).toBe(`Max-Age=${THIRTY_DAYS}`);
  });

  it('rejects a sign-in from a foreign origin with 403 and sets no cookie', async () => {
    const email = uniqueEmail('evil');
    await signUp(signUpBody({ email })).expect(200);

    const res = await signIn({ email, password: PASSWORD }, 'http://evil.example').expect(403);

    expect(setCookies(res)).toEqual([]);
  });
});

describe('session cookie in production (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ nodeEnv: 'production' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds Secure but no __Secure- prefix', async () => {
    const email = uniqueEmail('prod');
    const body = signUpBody({ email });
    await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(body)
      .expect(200);

    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(200);

    const cookie = sessionCookie(res)!;
    expect(cookie.startsWith('__Secure-')).toBe(false);
    expect(attribute(cookie, 'HttpOnly')).toBeDefined();
    expect(attribute(cookie, 'SameSite')?.toLowerCase()).toBe('samesite=lax');
    expect(attribute(cookie, 'Path')).toBe('Path=/');
    expect(attribute(cookie, 'Secure')).toBe('Secure');
  });
});
