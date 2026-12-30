import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, currentUserResponseSchema } from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, setCookies, signUpBody } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';

describe('PATCH /api/me (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUp = async () => {
    const body = signUpBody();
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(body)
      .expect(200);
    return { cookie: setCookies(res), email: body.email };
  };
  const patch = (cookie: string[], body: unknown) =>
    request(app.getHttpServer())
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send(body as object);
  const me = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/me').set('Cookie', cookie);
  const stored = (email: string) => prisma.user.findUniqueOrThrow({ where: { email } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('changes the name and the theme and keeps the time zone and the locale', async () => {
    const { cookie } = await signUp();

    const res = await patch(cookie, { name: '  Анна Ковалёва ', theme: 'dark' }).expect(200);

    const body = currentUserResponseSchema.parse(res.body);
    expect(body).toMatchObject({
      name: 'Анна Ковалёва',
      theme: 'dark',
      timezone: 'Europe/Moscow',
      locale: 'ru',
    });
    expect((await me(cookie).expect(200)).body).toEqual(res.body);
  });

  it('changes the time zone and the locale', async () => {
    const { cookie } = await signUp();

    const res = await patch(cookie, { timezone: 'Asia/Tokyo', locale: 'en' }).expect(200);

    expect(res.body).toMatchObject({ timezone: 'Asia/Tokyo', locale: 'en', theme: 'system' });
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a name of 65 characters', { name: 'а'.repeat(65) }],
    ['an unknown time zone', { timezone: 'Mars/Olympus' }],
    ['an unknown locale', { locale: 'de' }],
    ['an unknown theme', { theme: 'blue' }],
  ])('rejects %s and changes nothing', async (_title, change) => {
    const { cookie, email } = await signUp();
    const before = await stored(email);

    const res = await patch(cookie, { name: 'Борис', ...change }).expect(400);

    apiErrorSchema.parse(res.body);
    const after = await stored(email);
    expect(after).toMatchObject({
      name: before.name,
      timezone: before.timezone,
      locale: before.locale,
      theme: before.theme,
    });
  });

  it('rejects an empty request', async () => {
    const { cookie } = await signUp();

    const res = await patch(cookie, {}).expect(400);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(400);
  });

  it('rejects the email and avatarUrl fields and changes neither', async () => {
    const { cookie, email } = await signUp();
    const before = await stored(email);

    await patch(cookie, { email: 'other@example.com' }).expect(400);
    await patch(cookie, { name: 'Борис', avatarUrl: 'https://example.com/a.png' }).expect(400);

    const after = await stored(email);
    expect(after.email).toBe(email);
    expect(after.avatarUrl).toBe(before.avatarUrl);
    expect(after.name).toBe(before.name);
  });

  it('answers 401 without a session', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .send({ theme: 'dark' })
      .expect(401);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(401);
  });

  it.each([
    ['NUL', 'а\u0000б'],
    ['a lone surrogate', 'а\ud800б'],
  ])('answers 400 for %s in the name and changes nothing', async (_title, name) => {
    const { cookie, email } = await signUp();

    await patch(cookie, { name }).expect(400);

    expect((await stored(email)).name).toBe('Анна');
    await patch(cookie, { name: 'аб' }).expect(200);
  });
});
