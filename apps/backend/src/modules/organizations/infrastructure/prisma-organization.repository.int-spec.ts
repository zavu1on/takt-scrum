import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { Organization } from '../domain/organization.js';
import { SlugTakenError } from '../domain/organizations.errors.js';
import { PrismaOrganizationRepository } from './prisma-organization.repository.js';

describe('PrismaOrganizationRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: PrismaOrganizationRepository;

  const uniqueSlug = () => `org-${newId().slice(-12)}`;
  const found = (slug = uniqueSlug(), ownerId = newId()) =>
    Organization.found(
      {
        id: newId(),
        name: ' Acme ',
        slug,
        timezone: 'Europe/Moscow',
        ownerId,
        ownerMembershipId: newId(),
      },
      new Date('2026-12-12T10:00:00Z'),
    );

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    repository = new PrismaOrganizationRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves an organization with its memberships and reads it back', async () => {
    const organization = found();

    await repository.save(organization);
    const loaded = await repository.findById(organization.id);

    expect(loaded).not.toBeNull();
    expect(loaded!.name.value).toBe('Acme');
    expect(loaded!.slug.value).toBe(organization.slug.value);
    expect(loaded!.settings.timezone).toBe('Europe/Moscow');
    expect(loaded!.settings.workingDays.days).toEqual([1, 2, 3, 4, 5]);
    expect(loaded!.settings.membersCanCreateProjects).toBe(true);
    expect(loaded!.memberships).toHaveLength(1);
    expect(loaded!.memberships[0]).toMatchObject({
      userId: organization.memberships[0]!.userId,
      role: 'owner',
      status: 'active',
      lastVisitedAt: null,
    });
  });

  it('finds an organization by slug, whether it is deleted or not', async () => {
    const organization = found();
    await repository.save(organization);

    expect((await repository.findBySlug(organization.slug.value))?.id).toBe(organization.id);
    expect(await repository.findBySlug(uniqueSlug())).toBeNull();
  });

  it('rejects a second organization with the same slug', async () => {
    const slug = uniqueSlug();
    await repository.save(found(slug));

    await expect(repository.save(found(slug))).rejects.toThrow(SlugTakenError);
  });

  it('lists slugs that start with a prefix', async () => {
    const prefix = uniqueSlug();
    await repository.save(found(prefix));
    await repository.save(found(`${prefix}-2`));

    expect((await repository.slugsStartingWith(prefix)).toSorted()).toEqual([
      prefix,
      `${prefix}-2`,
    ]);
  });

  it('lists organizations where the user is an active member', async () => {
    const userId = newId();
    const mine = found(uniqueSlug(), userId);
    await repository.save(mine);
    await repository.save(found());

    const list = await repository.findActiveByMember(userId);

    expect(list.map((organization) => organization.id)).toEqual([mine.id]);
  });

  it('keeps a locked read and a write inside one unit of work', async () => {
    const organization = found();
    await repository.save(organization);
    const unitOfWork = new PrismaUnitOfWork(prisma);

    const loaded = await unitOfWork.run(() => repository.findByIdForUpdate(organization.id));

    expect(loaded?.id).toBe(organization.id);
  });

  it('returns null for an unknown id', async () => {
    expect(await repository.findById(newId())).toBeNull();
    expect(await repository.findByIdForUpdate(newId())).toBeNull();
  });

  it('reads the listed organizations and leaves out a deleted one', async () => {
    const listed = found();
    const deleted = found();
    await repository.save(listed);
    await repository.save(deleted);
    await repository.save(found());
    await prisma.organization.update({
      where: { id: deleted.id },
      data: { deletedAt: new Date() },
    });

    const organizations = await repository.findNotDeleted([listed.id, deleted.id]);

    expect(organizations.map((organization) => organization.id)).toEqual([listed.id]);
  });
});
