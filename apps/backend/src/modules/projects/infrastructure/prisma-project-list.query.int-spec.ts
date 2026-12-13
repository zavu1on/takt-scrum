import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaProjectListQuery } from './prisma-project-list.query.js';

describe('PrismaProjectListQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaProjectListQuery;

  const aMember = async (organizationId: string, name: string) => {
    const userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name,
        email: `${name}-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    const membershipId = newId();
    await prisma.membership.create({
      data: { id: membershipId, organizationId, userId, role: 'member', joinedAt: new Date() },
    });
    return membershipId;
  };
  /** An organization with Anna and Vera as members. */
  const anOrganization = async () => {
    const organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    return {
      organizationId,
      anna: await aMember(organizationId, 'anna'),
      vera: await aMember(organizationId, 'vera'),
    };
  };
  const aProject = async (organizationId: string, key: string, createdAt: string) => {
    const id = newId();
    await prisma.project.create({
      data: {
        id,
        organizationId,
        name: `Project ${key}`,
        key,
        defaultSprintDays: 14,
        createdAt: new Date(createdAt),
      },
    });
    return id;
  };
  const mark = (
    organizationId: string,
    projectId: string,
    membershipId: string,
    marks: { favoritedAt?: string; lastOpenedAt?: string },
  ) =>
    prisma.projectUserState.create({
      data: {
        organizationId,
        projectId,
        membershipId,
        favoritedAt: marks.favoritedAt ? new Date(marks.favoritedAt) : null,
        lastOpenedAt: marks.lastOpenedAt ? new Date(marks.lastOpenedAt) : null,
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaProjectListQuery(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists the projects the member does not belong to', async () => {
    const { organizationId, vera } = await anOrganization();
    await aProject(organizationId, 'TKT', '2026-12-01T10:00:00Z');
    await aProject(organizationId, 'WEB', '2026-12-02T10:00:00Z');

    const items = await query.listForMember(organizationId, vera);

    expect(items.map((item) => item.key).toSorted()).toEqual(['TKT', 'WEB']);
  });

  it('orders by the opening of the member, then unopened projects from the newest', async () => {
    const { organizationId, anna } = await anOrganization();
    const aaa = await aProject(organizationId, 'AAA', '2026-12-01T10:00:00Z');
    const bbb = await aProject(organizationId, 'BBB', '2026-12-02T10:00:00Z');
    await aProject(organizationId, 'CCC', '2026-12-03T10:00:00Z');
    await aProject(organizationId, 'DDD', '2026-12-04T10:00:00Z');
    await mark(organizationId, aaa, anna, { lastOpenedAt: '2026-12-10T10:00:00Z' });
    await mark(organizationId, bbb, anna, { lastOpenedAt: '2026-12-11T10:00:00Z' });

    const items = await query.listForMember(organizationId, anna);

    expect(items.map((item) => item.key)).toEqual(['BBB', 'AAA', 'DDD', 'CCC']);
  });

  it('does not show the marks of other members', async () => {
    const { organizationId, anna, vera } = await anOrganization();
    const tkt = await aProject(organizationId, 'TKT', '2026-12-01T10:00:00Z');
    await mark(organizationId, tkt, anna, {
      favoritedAt: '2026-12-10T10:00:00Z',
      lastOpenedAt: '2026-12-10T11:00:00Z',
    });

    const [forVera] = await query.listForMember(organizationId, vera);
    const [forAnna] = await query.listForMember(organizationId, anna);

    expect(forVera).toMatchObject({ isFavorite: false, lastOpenedAt: null });
    expect(forAnna).toMatchObject({
      isFavorite: true,
      lastOpenedAt: new Date('2026-12-10T11:00:00Z'),
    });
  });

  it('does not list the projects of another organization', async () => {
    const acme = await anOrganization();
    const beta = await anOrganization();
    await aProject(beta.organizationId, 'BET', '2026-12-01T10:00:00Z');

    expect(await query.listForMember(acme.organizationId, acme.anna)).toEqual([]);
  });
});
