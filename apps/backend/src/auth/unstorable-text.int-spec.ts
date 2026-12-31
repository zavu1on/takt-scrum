import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { createTestApp } from '../../test/create-test-app.js';
import {
  ORIGIN,
  PASSWORD,
  sessionCookie,
  setCookies,
  signUpBody,
} from '../../test/auth-helpers.js';

describe('text that cannot be stored in /api/auth/* (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const post = (path: string, body: object, cookie: string[] = []) =>
    request(app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['NUL', 'а\u0000б'],
    ['a lone surrogate', 'а\ud800б'],
  ])('rejects a sign-up with %s in the name and creates no account', async (_title, name) => {
    const body = signUpBody({ name });

    const res = await post('sign-up/email', body).expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(await prisma.user.count({ where: { email: body.email } })).toBe(0);
  });

  it.each([
    ['NUL', 'correct\u0000horse-1'],
    ['a lone surrogate', 'correct\ud800horse-1'],
  ])('accepts a password with %s in every password field', async (_title, password) => {
    const body = signUpBody({ password });
    await post('sign-up/email', body).expect(200);

    const signIn = await post('sign-in/email', { email: body.email, password }).expect(200);
    const cookie = setCookies(signIn);

    const newPassword = `${password}-new`;
    await post('change-password', { currentPassword: password, newPassword }, cookie).expect(200);
    const again = await post('sign-in/email', { email: body.email, password: newPassword }).expect(
      200,
    );
    expect(sessionCookie(again)).toBeDefined();
  });

  it.each([
    ['an object', { additionalData: { note: 'а\u0000б' } }],
    ['an array', { scopes: ['user:email', 'а\ud800б'] }],
    ['a deeply nested value', { additionalData: { list: [{ note: 'а\u0000б' }] } }],
  ])('rejects such a character inside %s', async (_title, extra) => {
    const res = await post('sign-in/social', { provider: 'github', ...extra }).expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  describe('sign-in, password reset and profile', () => {
    const signedUp = async () => {
      const body = signUpBody();
      const res = await post('sign-up/email', body).expect(200);
      return { email: body.email as string, cookie: setCookies(res) };
    };
    const stored = (email: string) => prisma.user.findUniqueOrThrow({ where: { email } });
    const sessions = async (email: string) =>
      prisma.session.count({ where: { userId: (await stored(email)).id } });

    it.each([
      ['the email of a sign-in', 'sign-in/email', { email: 'a\u0000b@example.com', password: 'x' }],
      [
        'the token of a password reset',
        'reset-password',
        { token: 'a\u0000b', newPassword: 'new-horse-1' },
      ],
      ['the token of a session to revoke', 'revoke-session', { token: 'a\u0000b' }],
      ['the name of the user', 'update-user', { name: 'а\u0000б' }],
      ['the image of the user', 'update-user', { image: 'https://example.com/a\u0000b' }],
    ])('rejects NUL in %s and changes nothing', async (_title, path, body) => {
      const { email, cookie } = await signedUp();
      const before = await stored(email);
      const sessionsBefore = await sessions(email);

      const res = await post(path, body, cookie).expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(await stored(email)).toEqual(before);
      expect(await sessions(email)).toBe(sessionsBefore);
      await post('sign-in/email', { email, password: PASSWORD }).expect(200);
    });

    it('does not count a rejected request as a failed sign-in attempt', async () => {
      const { email } = await signedUp();

      for (let attempt = 0; attempt < 10; attempt++) {
        await post('sign-in/email', { email, password: 'wrong-password', note: 'a\u0000b' }).expect(
          400,
        );
      }

      const res = await post('sign-in/email', { email, password: PASSWORD }).expect(200);
      expect(res.body.user).toMatchObject({ email });
    });
  });
});
