import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CreatorOrganizationRoles, ProjectCreator } from '../domain/project-creator.js';
import { ProjectRoles } from '../domain/project-roles.js';
import { Project } from '../domain/project.js';
import { ScrumRoles } from '../domain/project-access.js';
import { AlreadyProjectMemberError, ProjectKeyTakenError } from '../domain/projects.errors.js';
import { PrismaProjectRepository } from './prisma-project.repository.js';

describe('PrismaProjectRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: PrismaProjectRepository;

  /** Stores an organization with one membership, because projects reference both. */
  const anOrganization = async () => {
    const organizationId = newId();
    const userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Anna',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    const membershipId = newId();
    await prisma.membership.create({
      data: { id: membershipId, organizationId, userId, role: 'owner', joinedAt: new Date() },
    });
    return { organizationId, membershipId };
  };
  const aNewProject = (
    org: { organizationId: string; membershipId: string },
    key: string,
    description: string | null = 'Our product',
  ) =>
    Project.create(
      {
        organizationId: org.organizationId,
        memberId: newId(),
        key,
        name: 'Takt',
        description,
        sprintLength: 21,
      },
      ProjectCreator.of(org.membershipId, CreatorOrganizationRoles.Owner, true),
      newId(),
      new Date('2026-12-12T10:00:00Z'),
    );

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    repository = new PrismaProjectRepository(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves a project with its Lead and loads it by key', async () => {
    const org = await anOrganization();
    const project = aNewProject(org, 'TKT');

    await repository.add(project);
    const loaded = await repository.findByKey(org.organizationId, 'TKT');

    expect(loaded).not.toBeNull();
    expect(loaded!.id).toBe(project.id);
    expect(loaded!.name.value).toBe('Takt');
    expect(loaded!.description?.value).toBe('Our product');
    expect(loaded!.sprintLength.days).toBe(21);
    expect(loaded!.createdAt).toEqual(new Date('2026-12-12T10:00:00Z'));
    expect(loaded!.archivedAt).toBeNull();
    expect(loaded!.members).toHaveLength(1);
    expect(loaded!.members[0]).toMatchObject({
      id: project.members[0]!.id,
      membershipId: org.membershipId,
      role: ProjectRoles.Lead,
    });
    const rows = await prisma.projectMember.findMany({ where: { projectId: project.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ organizationId: org.organizationId, role: 'lead' });
  });

  it('stores a project without a description', async () => {
    const org = await anOrganization();
    await repository.add(aNewProject(org, 'TKT', null));

    expect((await repository.findByKey(org.organizationId, 'TKT'))?.description).toBeNull();
  });

  it('finds a project only inside its organization', async () => {
    const acme = await anOrganization();
    const beta = await anOrganization();
    await repository.add(aNewProject(acme, 'TKT'));

    expect(await repository.findByKey(beta.organizationId, 'TKT')).toBeNull();
    expect(await repository.findByKey(acme.organizationId, 'NOPE')).toBeNull();
  });

  it('lists the taken keys that start with a prefix inside the organization', async () => {
    const acme = await anOrganization();
    const beta = await anOrganization();
    await repository.add(aNewProject(acme, 'TKT'));
    await repository.add(aNewProject(acme, 'TKTA'));
    await repository.add(aNewProject(acme, 'OTHER'));
    await repository.add(aNewProject(beta, 'TKTB'));

    const keys = await repository.takenKeysStartingWith(acme.organizationId, 'TKT');

    expect(keys.toSorted()).toEqual(['TKT', 'TKTA']);
  });

  it('rejects a second project with the same key in the organization and keeps the first', async () => {
    const org = await anOrganization();
    const first = aNewProject(org, 'TKT');
    await repository.add(first);

    await expect(repository.add(aNewProject(org, 'TKT'))).rejects.toThrow(ProjectKeyTakenError);

    const loaded = await repository.findByKey(org.organizationId, 'TKT');
    expect(loaded?.id).toBe(first.id);
    expect(await prisma.project.count({ where: { organizationId: org.organizationId } })).toBe(1);
  });

  it('keeps the key of an archived project taken', async () => {
    const org = await anOrganization();
    await repository.add(aNewProject(org, 'OLD'));
    await prisma.project.updateMany({
      where: { organizationId: org.organizationId },
      data: { archivedAt: new Date() },
    });

    await expect(repository.add(aNewProject(org, 'OLD'))).rejects.toThrow(ProjectKeyTakenError);
  });

  it('allows the same key in another organization', async () => {
    const acme = await anOrganization();
    const beta = await anOrganization();
    await repository.add(aNewProject(acme, 'TKT'));

    await repository.add(aNewProject(beta, 'TKT'));

    expect((await repository.findByKey(beta.organizationId, 'TKT'))?.organizationId).toBe(
      beta.organizationId,
    );
  });

  describe('saving the members', () => {
    /** Stores one more active membership in the organization of the project. */
    const anotherMembership = async (organizationId: string) => {
      const userId = newId();
      await prisma.user.create({
        data: {
          id: userId,
          name: 'Vera',
          email: `vera-${userId}@example.com`,
          emailVerified: true,
          timezone: 'UTC',
        },
      });
      const id = newId();
      await prisma.membership.create({
        data: { id, organizationId, userId, role: 'member', joinedAt: new Date() },
      });
      return id;
    };
    const anAddedMember = (membershipId: string) => ({
      id: newId(),
      membershipId,
      role: ProjectRoles.Member,
      scrumRole: ScrumRoles.Developer,
      addedAt: new Date('2026-12-13T10:00:00Z'),
    });

    it('inserts an added member with the scrum role and the added time', async () => {
      const org = await anOrganization();
      await repository.add(aNewProject(org, 'TKT'));
      const veraId = await anotherMembership(org.organizationId);
      const project = (await repository.findByKeyForUpdate(org.organizationId, 'TKT'))!;
      const member = project.addMember(anAddedMember(veraId));

      await repository.save(project);

      const row = await prisma.projectMember.findUniqueOrThrow({ where: { id: member.id } });
      expect(row).toMatchObject({
        membershipId: veraId,
        role: 'member',
        scrumRole: 'developer',
        createdAt: new Date('2026-12-13T10:00:00Z'),
      });
      const loaded = await repository.findByKey(org.organizationId, 'TKT');
      expect(loaded?.memberByMembershipId(veraId)?.addedAt).toEqual(
        new Date('2026-12-13T10:00:00Z'),
      );
    });

    it('updates the role and the scrum role of a changed member', async () => {
      const org = await anOrganization();
      await repository.add(aNewProject(org, 'TKT'));
      const veraId = await anotherMembership(org.organizationId);
      const added = (await repository.findByKey(org.organizationId, 'TKT'))!;
      added.addMember(anAddedMember(veraId));
      await repository.save(added);
      const project = (await repository.findByKeyForUpdate(org.organizationId, 'TKT'))!;

      project.changeMember(veraId, { role: ProjectRoles.Viewer, scrumRole: null });
      await repository.save(project);

      const row = await prisma.projectMember.findFirstOrThrow({ where: { membershipId: veraId } });
      expect(row).toMatchObject({ role: 'viewer', scrumRole: null });
    });

    it('deletes the row of a removed member and keeps the others', async () => {
      const org = await anOrganization();
      await repository.add(aNewProject(org, 'TKT'));
      const veraId = await anotherMembership(org.organizationId);
      const added = (await repository.findByKey(org.organizationId, 'TKT'))!;
      added.addMember(anAddedMember(veraId));
      await repository.save(added);
      const project = (await repository.findByKeyForUpdate(org.organizationId, 'TKT'))!;

      project.removeMember(veraId);
      await repository.save(project);

      const rows = await prisma.projectMember.findMany({ where: { projectId: project.id } });
      expect(rows.map((row) => row.membershipId)).toEqual([org.membershipId]);
    });

    it('throws AlreadyProjectMemberError when another request inserted the same membership', async () => {
      const org = await anOrganization();
      await repository.add(aNewProject(org, 'TKT'));
      const veraId = await anotherMembership(org.organizationId);
      const first = (await repository.findByKey(org.organizationId, 'TKT'))!;
      const second = (await repository.findByKey(org.organizationId, 'TKT'))!;
      first.addMember(anAddedMember(veraId));
      second.addMember(anAddedMember(veraId));
      await repository.save(first);

      await expect(repository.save(second)).rejects.toThrow(AlreadyProjectMemberError);

      expect(await prisma.projectMember.count({ where: { membershipId: veraId } })).toBe(1);
    });

    it('finds a project for update only inside its organization', async () => {
      const acme = await anOrganization();
      const beta = await anOrganization();
      await repository.add(aNewProject(acme, 'TKT'));

      expect(await repository.findByKeyForUpdate(beta.organizationId, 'TKT')).toBeNull();
      expect((await repository.findByKeyForUpdate(acme.organizationId, 'TKT'))?.key.value).toBe(
        'TKT',
      );
    });
  });

  it('lists the keys of the listed projects and leaves out an archived one', async () => {
    const acme = await anOrganization();
    const listed = aNewProject(acme, 'TKT');
    const archived = aNewProject(acme, 'WEB');
    await repository.add(listed);
    await repository.add(archived);
    await repository.add(aNewProject(acme, 'API'));
    await prisma.project.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });

    expect(await repository.listKeys([listed.id, archived.id])).toEqual([
      { id: listed.id, key: 'TKT' },
    ]);
  });
});
