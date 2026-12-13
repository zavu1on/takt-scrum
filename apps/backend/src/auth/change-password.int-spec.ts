import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ORIGIN, PASSWORD, setCookies, signUpBody, uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';

const NEW_PASSWORD = 'new-horse-battery';

describe('password change (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const signUp = async (email: string) =>
    setCookies(
      await request(app.getHttpServer())
        .post('/api/auth/sign-up/email')
        .set('Origin', ORIGIN)
        .send(signUpBody({ email }))
        .expect(200),
    );
  const signIn = (email: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password });
  const changePassword = (cookie: string[], body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send(body);
  const me = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/me').set('Cookie', cookie);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('changes the password, keeps the current session and ends the other one', async () => {
    const email = uniqueEmail('anna');
    const first = await signUp(email);
    const second = setCookies(await signIn(email, PASSWORD).expect(200));

    // The client asks to keep the other sessions, but the server ignores it.
    const res = await changePassword(first, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
      revokeOtherSessions: false,
    }).expect(200);

    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
    // Better Auth issues a fresh session for the current device and sets its cookie.
    expect((await me(setCookies(res))).status).toBe(200);
    expect((await me(second)).status).toBe(401);
  });

  it('rejects a wrong current password with INVALID_PASSWORD and keeps the password', async () => {
    const email = uniqueEmail('anna');
    const cookie = await signUp(email);

    const res = await changePassword(cookie, {
      currentPassword: 'wrong-password-1',
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_PASSWORD');
    await signIn(email, PASSWORD).expect(200);
  });

  it('rejects a user without a password and creates no password', async () => {
    const email = uniqueEmail('boris');
    const cookie = await signUp(email);
    // Make the user passwordless: drop the credential account, add a github one.
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.account.deleteMany({ where: { userId: user.id } });
    await prisma.account.create({
      data: { id: randomUUID(), userId: user.id, providerId: 'github', accountId: 'gh-boris' },
    });

    const res = await changePassword(cookie, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CREDENTIAL_ACCOUNT_NOT_FOUND');
    expect(
      await prisma.account.count({ where: { userId: user.id, providerId: 'credential' } }),
    ).toBe(0);
    await signIn(email, NEW_PASSWORD).expect(401);
  });
});
