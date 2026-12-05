import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, currentUserResponseSchema } from '@takt/contracts';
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
import { PrismaService } from '../prisma/prisma.service.js';

describe('API protected by the session (integration)', () => {
  let app: INestApplication;

  const me = (cookie?: string) => {
    const req = request(app.getHttpServer()).get('/api/me').set('Origin', ORIGIN);
    return cookie === undefined ? req : req.set('Cookie', cookie);
  };

  const signUp = async (overrides: Record<string, unknown> = {}) => {
    const body = signUpBody(overrides);
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(body)
      .expect(200);
    return { body, cookie: sessionCookie(res)!.split(';')[0]! };
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 401 in the ApiError format when there is no session cookie', async () => {
    const res = await me().expect(401);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(401);
  });

  it('answers 200 with a valid session', async () => {
    const { cookie } = await signUp();

    const res = await me(cookie);

    expect(res.status).toBe(200);
  });

  it('answers 401 for a cookie that the system did not issue', async () => {
    const res = await me('better-auth.session_token=forged.value').expect(401);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(401);
  });

  it('ends the session on sign-out: the cookie is cleared and the old cookie gets 401', async () => {
    const { cookie } = await signUp();

    const out = await request(app.getHttpServer())
      .post('/api/auth/sign-out')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .expect(200);

    expect(sessionCookie(out)).toMatch(/Max-Age=0/);
    await me(cookie).expect(401);
  });

  it('keeps /api/health public', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');

    expect(res.status).not.toBe(401);
  });

  it('returns the profile of the current user', async () => {
    const email = uniqueEmail('profile');
    const { cookie } = await signUp({ email, timezone: 'Europe/Moscow' });

    const res = await me(cookie).expect(200);

    expect(currentUserResponseSchema.parse(res.body)).toMatchObject({
      email,
      name: 'Анна',
      emailVerified: false,
      avatarUrl: null,
      timezone: 'Europe/Moscow',
      locale: 'ru',
      theme: 'system',
    });
  });

  it('does not expose the password, the session token or the deletion mark', async () => {
    const { cookie } = await signUp();

    const res = await me(cookie).expect(200);

    expect(Object.keys(res.body).toSorted()).toEqual(
      [
        'avatarUrl',
        'email',
        'emailVerified',
        'id',
        'locale',
        'name',
        'theme',
        'timezone',
      ].toSorted(),
    );
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
  });
});

const getMe = (agent: ReturnType<typeof request.agent>) =>
  agent.get('/api/me').set('Origin', ORIGIN);

describe('session lifetime (integration)', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Signs up, signs in with the given rememberMe and returns an agent that keeps the cookies. */
  const signedIn = async (rememberMe: boolean) => {
    const body = signUpBody();
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body).expect(200);
    await agent
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email: body.email, password: PASSWORD, rememberMe })
      .expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    const session = await prisma.session.findFirstOrThrow({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return { agent, sessionId: session.id };
  };

  /** Moves the session back in time as if it was last renewed `age` ms ago. */
  const ageSession = (sessionId: string, age: number, lifetime: number) => {
    const now = Date.now();
    return prisma.session.update({
      where: { id: sessionId },
      data: {
        createdAt: new Date(now - age),
        updatedAt: new Date(now - age),
        expiresAt: new Date(now - age + lifetime),
      },
    });
  };

  it('renews a remembered session that was last renewed 2 days ago', async () => {
    const { agent, sessionId } = await signedIn(true);
    await ageSession(sessionId, 2 * DAY_MS, THIRTY_DAYS_SECONDS * 1000);

    const res = await getMe(agent).expect(200);

    expect(sessionCookie(res)).toContain(`Max-Age=${THIRTY_DAYS_SECONDS}`);
    const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    const secondsLeft = (stored.expiresAt.getTime() - Date.now()) / 1000;
    expect(secondsLeft).toBeGreaterThan(THIRTY_DAYS_SECONDS - 60);
    expect(secondsLeft).toBeLessThanOrEqual(THIRTY_DAYS_SECONDS);
  });

  it('does not renew a session that was renewed an hour ago', async () => {
    const { agent, sessionId } = await signedIn(true);
    const before = await ageSession(sessionId, HOUR_MS, THIRTY_DAYS_SECONDS * 1000);

    const res = await getMe(agent).expect(200);

    expect(sessionCookie(res)).toBeUndefined();
    const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(stored.expiresAt).toEqual(before.expiresAt);
  });

  it('answers 401 for a remembered session that was inactive for 31 days', async () => {
    const { agent, sessionId } = await signedIn(true);
    await ageSession(sessionId, 31 * DAY_MS, THIRTY_DAYS_SECONDS * 1000);

    const res = await getMe(agent);

    expect(res.status).toBe(401);
  });

  it('does not renew a session without "remember me" and ends it after 24 hours', async () => {
    const { agent, sessionId } = await signedIn(false);
    const before = await ageSession(sessionId, 23 * HOUR_MS, DAY_MS);

    const res = await getMe(agent).expect(200);

    expect(sessionCookie(res)).toBeUndefined();
    const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(stored.expiresAt).toEqual(before.expiresAt);

    await ageSession(sessionId, 25 * HOUR_MS, DAY_MS);
    await getMe(agent).expect(401);
  });
});
