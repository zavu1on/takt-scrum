import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { newId } from '../shared/domain/id.js';
import { createUserDirectory, type UserDirectory } from './user-directory.js';

describe('createUserDirectory', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let directory: UserDirectory;

  const insertUser = async (overrides: { email?: string; deletedAt?: Date } = {}) => {
    const id = newId();
    const email = overrides.email ?? uniqueEmail();
    await prisma.user.create({
      data: {
        id,
        email,
        name: 'Вера',
        timezone: 'UTC',
        locale: 'en',
        emailVerified: true,
        avatarUrl: 'https://example.com/a.png',
        deletedAt: overrides.deletedAt ?? null,
      },
    });
    return { id, email };
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    directory = createUserDirectory(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds users by id with the fields the organizations need', async () => {
    const first = await insertUser();
    const second = await insertUser();

    const found = await directory.findByIds([first.id, second.id, newId()]);

    expect(found).toHaveLength(2);
    expect(found.find((user) => user.id === first.id)).toEqual({
      id: first.id,
      name: 'Вера',
      email: first.email,
      avatarUrl: 'https://example.com/a.png',
      locale: 'en',
      timezone: 'UTC',
      emailVerified: true,
    });
  });

  it('returns nothing for an empty list of ids', async () => {
    expect(await directory.findByIds([])).toEqual([]);
  });

  it('finds a user by email ignoring the case', async () => {
    const user = await insertUser({ email: `Mixed.${newId()}@Example.com`.toLowerCase() });

    const found = await directory.findByEmail(user.email.toUpperCase());

    expect(found?.id).toBe(user.id);
  });

  it('does not return a deleted user by id or by email', async () => {
    const user = await insertUser({ deletedAt: new Date() });

    expect(await directory.findByIds([user.id])).toEqual([]);
    expect(await directory.findByEmail(user.email)).toBeNull();
  });

  it('returns null for an unknown email', async () => {
    expect(await directory.findByEmail(uniqueEmail())).toBeNull();
  });
});
