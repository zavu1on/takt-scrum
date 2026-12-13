import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ORIGIN,
  PASSWORD,
  sessionCookie,
  setCookies,
  signUpBody,
  uniqueEmail,
} from '../../../test/auth-helpers.js';
import { createTestApp } from '../../../test/create-test-app.js';

describe('failed sign-in limit (integration)', () => {
  let app: INestApplication;

  const signUp = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body);
  const signIn = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
    request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .set(headers)
      .send(body);
  const failTimes = async (email: string, times: number, headers: Record<string, string> = {}) => {
    for (let i = 0; i < times; i++) {
      await signIn({ email, password: 'wrong-password-1' }, headers).expect(401);
    }
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks the sixth attempt with 429, Retry-After and no cookie even with the right password', async () => {
    const email = uniqueEmail('anna');
    await signUp(signUpBody({ email })).expect(200);
    await failTimes(email, 5);

    const res = await signIn({ email, password: PASSWORD });

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
    expect(setCookies(res)).toEqual([]);
  });

  it('lets another email sign in from the same IP while the first one is blocked', async () => {
    const anna = uniqueEmail('anna');
    const boris = uniqueEmail('boris');
    await signUp(signUpBody({ email: anna })).expect(200);
    await signUp(signUpBody({ email: boris, name: 'Борис' })).expect(200);
    await failTimes(anna, 5);
    await signIn({ email: anna, password: PASSWORD }).expect(429);

    const res = await signIn({ email: boris, password: PASSWORD }).expect(200);

    expect(sessionCookie(res)).toBeDefined();
  });

  it('does not reset the limit when the client fakes X-Forwarded-For', async () => {
    const email = uniqueEmail('spoof');
    await signUp(signUpBody({ email })).expect(200);
    await failTimes(email, 5, { 'X-Forwarded-For': '203.0.113.1' });

    const res = await signIn({ email, password: PASSWORD }, { 'X-Forwarded-For': '203.0.113.2' });

    expect(res.status).toBe(429);
    expect(setCookies(res)).toEqual([]);
  });

  it('starts counting again after a successful sign-in', async () => {
    const email = uniqueEmail('reset');
    await signUp(signUpBody({ email })).expect(200);
    await failTimes(email, 4);
    await signIn({ email, password: PASSWORD }).expect(200);

    await failTimes(email, 4);

    const res = await signIn({ email, password: PASSWORD });

    expect(res.status).toBe(200);
  });

  it('does not count a request with a malformed email', async () => {
    const email = uniqueEmail('format');
    await signUp(signUpBody({ email })).expect(200);
    for (let i = 0; i < 6; i++) {
      await signIn({ email: 'not-an-email', password: 'wrong-password-1' }).expect(400);
    }

    const res = await signIn({ email, password: PASSWORD });

    expect(res.status).toBe(200);
  });
});
