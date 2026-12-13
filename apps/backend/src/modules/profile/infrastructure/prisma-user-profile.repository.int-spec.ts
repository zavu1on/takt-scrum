import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../../../shared/domain/id.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { uniqueEmail } from '../../../../test/auth-helpers.js';
import { EmailProof } from '../domain/deletion-proof.js';
import { ExternalAvatar, StoredAvatar } from '../domain/avatar.js';
import { Locales, Themes } from '../domain/preferences.js';
import { PrismaUserProfileRepository } from './prisma-user-profile.repository.js';

describe('PrismaUserProfileRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: PrismaUserProfileRepository;

  const insertUser = async (overrides: { avatarUrl?: string; withPassword?: boolean } = {}) => {
    const id = newId();
    await prisma.user.create({
      data: {
        id,
        email: uniqueEmail(),
        name: 'Анна',
        timezone: 'Europe/Moscow',
        avatarUrl: overrides.avatarUrl ?? null,
        accounts: {
          create: {
            id: newId(),
            providerId: overrides.withPassword === false ? 'github' : 'credential',
            accountId: id,
          },
        },
      },
    });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    repository = new PrismaUserProfileRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads a profile with its defaults and a password', async () => {
    const id = await insertUser();

    const profile = await repository.findById(id);

    expect(profile?.name.value).toBe('Анна');
    expect(profile?.timezone.value).toBe('Europe/Moscow');
    expect(profile?.locale).toBe(Locales.Ru);
    expect(profile?.theme).toBe(Themes.System);
    expect(profile?.avatar).toBeNull();
    expect(profile?.hasPassword).toBe(true);
  });

  it('reports a user without a credential account as having no password', async () => {
    const id = await insertUser({ withPassword: false });

    expect((await repository.findById(id))?.hasPassword).toBe(false);
  });

  it('recognises a stored avatar by its prefix and an external one otherwise', async () => {
    const stored = await insertUser({ avatarUrl: '/api/avatars/abc' });
    const external = await insertUser({ avatarUrl: 'https://avatars.githubusercontent.com/u/1' });

    expect((await repository.findById(stored))?.avatar).toEqual(new StoredAvatar('abc'));
    expect((await repository.findById(external))?.avatar).toEqual(
      new ExternalAvatar('https://avatars.githubusercontent.com/u/1'),
    );
  });

  it('saves the changed fields and reads them back', async () => {
    const id = await insertUser();
    const profile = await repository.findById(id);

    await repository.save(
      profile!
        .rename(' Анна Ковалёва ')
        .changeTimeZone('Asia/Tokyo')
        .changeLocale(Locales.En)
        .changeTheme(Themes.Dark),
    );

    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      name: 'Анна Ковалёва',
      timezone: 'Asia/Tokyo',
      locale: 'en',
      theme: 'dark',
    });
    expect((await repository.findById(id))?.theme).toBe(Themes.Dark);
  });

  it('does not find a deleted user or an unknown id', async () => {
    const id = await insertUser();
    await prisma.user.update({ where: { id }, data: { deletedAt: new Date() } });

    expect(await repository.findById(id)).toBeNull();
    expect(await repository.findById(newId())).toBeNull();
  });

  it('marks a deleted profile and ends all sessions of the user in one save', async () => {
    const id = await insertUser({ withPassword: false });
    const other = await insertUser();
    const session = (userId: string) => ({
      id: newId(),
      userId,
      token: newId(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await prisma.session.createMany({ data: [session(id), session(id), session(other)] });
    const profile = await repository.findById(id);
    const now = new Date('2026-05-01T12:00:00Z');

    await repository.save(profile!.delete(new EmailProof(profile!.email, now), now));

    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row.deletedAt).toEqual(now);
    expect(await prisma.session.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: other } })).toBe(1);
    expect(await prisma.account.count({ where: { userId: id } })).toBe(1);
  });
});
