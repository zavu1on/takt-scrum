import { hash } from '@node-rs/argon2';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { ARGON2_OPTIONS } from '../../../auth/argon2-options.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { Argon2PasswordVerifier } from './argon2-password-verifier.js';

describe('Argon2PasswordVerifier', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let verifier: Argon2PasswordVerifier;

  const insertUser = async (providerId: string, password: string | null) => {
    const id = newId();
    await prisma.user.create({
      data: {
        id,
        email: uniqueEmail(),
        name: 'Анна',
        timezone: 'Europe/Moscow',
        accounts: { create: { id: newId(), providerId, accountId: id, password } },
      },
    });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    verifier = new Argon2PasswordVerifier(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts the password that was hashed with the auth parameters', async () => {
    const id = await insertUser('credential', await hash('correct-horse-1', ARGON2_OPTIONS));

    expect(await verifier.verify(id, 'correct-horse-1')).toBe(true);
  });

  it('rejects another password', async () => {
    const id = await insertUser('credential', await hash('correct-horse-1', ARGON2_OPTIONS));

    expect(await verifier.verify(id, 'wrong-horse-1')).toBe(false);
  });

  it('rejects any password of a user without a credential account', async () => {
    const id = await insertUser('github', null);

    expect(await verifier.verify(id, 'correct-horse-1')).toBe(false);
  });

  it('rejects any password of an unknown user', async () => {
    expect(await verifier.verify(newId(), 'correct-horse-1')).toBe(false);
  });
});
