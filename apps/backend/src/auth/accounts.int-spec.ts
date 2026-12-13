import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ORIGIN, setCookies, signUpBody, uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';

describe('sign-in methods (integration)', () => {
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
  const listAccounts = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/auth/list-accounts').set('Cookie', cookie);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists only the password after sign-up with email and password', async () => {
    const cookie = await signUp(uniqueEmail('anna'));

    const res = await listAccounts(cookie).expect(200);

    expect(res.body.map((account: { providerId: string }) => account.providerId)).toEqual([
      'credential',
    ]);
  });

  it('lists the password and GitHub after GitHub is linked', async () => {
    const email = uniqueEmail('anna');
    const cookie = await signUp(email);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.account.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        providerId: 'github',
        accountId: `gh-${randomUUID()}`,
        accessToken: 'gho_secret',
        refreshToken: 'ghr_secret',
        idToken: 'id_secret',
      },
    });

    const res = await listAccounts(cookie).expect(200);

    expect(
      res.body.map((account: { providerId: string }) => account.providerId).toSorted(),
    ).toEqual(['credential', 'github']);
  });

  it('exposes no tokens and no password hash', async () => {
    const email = uniqueEmail('anna');
    const cookie = await signUp(email);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.account.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        providerId: 'github',
        accountId: `gh-${randomUUID()}`,
        accessToken: 'gho_secret',
        refreshToken: 'ghr_secret',
        idToken: 'id_secret',
      },
    });
    const credential = await prisma.account.findFirstOrThrow({
      where: { userId: user.id, providerId: 'credential' },
    });

    const res = await listAccounts(cookie).expect(200);

    const raw = JSON.stringify(res.body);
    for (const secret of ['gho_secret', 'ghr_secret', 'id_secret', credential.password!]) {
      expect(raw).not.toContain(secret);
    }
    for (const account of res.body) {
      expect(account).not.toHaveProperty('password');
      expect(account).not.toHaveProperty('accessToken');
      expect(account).not.toHaveProperty('refreshToken');
      expect(account).not.toHaveProperty('idToken');
    }
  });
});
