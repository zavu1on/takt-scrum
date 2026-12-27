import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaMyIssuesQuery } from './prisma-my-issues.query.js';

describe('PrismaMyIssuesQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaMyIssuesQuery;

  type Project = { organizationId: string; projectId: string };

  const aUser = async (name: string) => {
    const id = newId();
    await prisma.user.create({
      data: { id, name, email: `${name}-${id}@example.com`, emailVerified: true, timezone: 'UTC' },
    });
    return id;
  };

  const anOrganization = async () => {
    const id = newId();
    await prisma.organization.create({
      data: {
        id,
        name: 'Acme',
        slug: `acme-${id.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    return id;
  };

  const aProject = async (organizationId: string, key: string): Promise<Project> => {
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: key, key, defaultSprintDays: 14 },
    });
    return { organizationId, projectId };
  };

  const anIssue = (
    project: Project,
    reporterId: string,
    number: number,
    fields: {
      assigneeId?: string | null;
      status?: 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';
      deletedAt?: Date;
    } = {},
  ) =>
    prisma.issue.create({
      data: {
        id: newId(),
        organizationId: project.organizationId,
        projectId: project.projectId,
        number,
        type: 'story',
        title: `Issue ${number}`,
        status: fields.status ?? 'todo',
        completedAt: fields.status === 'done' ? new Date() : null,
        priority: 'high',
        storyPoints: 5,
        reporterId,
        assigneeId: fields.assigneeId ?? null,
        backlogRank: `i${String(number).padStart(5, '0')}`,
        statusChangedAt: new Date(),
        deletedAt: fields.deletedAt ?? null,
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaMyIssuesQuery(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('leaves out done, deleted, unassigned issues and issues of other users', async () => {
    const anna = await aUser('anna');
    const boris = await aUser('boris');
    const project = await aProject(await anOrganization(), 'TKT');
    await anIssue(project, boris, 1, { assigneeId: anna, status: 'done' });
    await anIssue(project, boris, 2, { assigneeId: anna, deletedAt: new Date() });
    await anIssue(project, boris, 3, { assigneeId: anna, status: 'review' });
    await anIssue(project, boris, 4, { assigneeId: boris });
    await anIssue(project, boris, 5);

    const issues = await query.openAssignedTo(project.organizationId, [project.projectId], anna);

    expect(issues.map((issue) => issue.number)).toEqual([3]);
  });

  it('reads only the listed projects of the organization', async () => {
    const anna = await aUser('anna');
    const organizationId = await anOrganization();
    const listed = await aProject(organizationId, 'TKT');
    const unlisted = await aProject(organizationId, 'OLD');
    const foreign = await aProject(await anOrganization(), 'BET');
    for (const project of [listed, unlisted, foreign]) {
      await anIssue(project, anna, 1, { assigneeId: anna });
    }

    const issues = await query.openAssignedTo(
      organizationId,
      [listed.projectId, foreign.projectId],
      anna,
    );

    expect(issues.map((issue) => issue.projectId)).toEqual([listed.projectId]);
  });

  it('returns the fields of an issue with the reason of its blocker and the blocking issue', async () => {
    const anna = await aUser('anna');
    const project = await aProject(await anOrganization(), 'TKT');
    const blocking = await anIssue(project, anna, 2);
    const issue = await anIssue(project, anna, 1, { assigneeId: anna, status: 'in_progress' });
    const blocked = await prisma.issue.update({
      where: { id: issue.id },
      data: { isBlocked: true, blockedReason: 'Ждём доступ', blockedByIssueId: blocking.id },
    });

    const views = await query.openAssignedTo(project.organizationId, [project.projectId], anna);

    expect(views).toEqual([
      {
        id: issue.id,
        projectId: project.projectId,
        number: 1,
        type: 'story',
        title: 'Issue 1',
        status: 'in_progress',
        priority: 'high',
        storyPoints: 5,
        blocker: {
          reason: 'Ждём доступ',
          blockingIssue: { id: blocking.id, number: 2, title: 'Issue 2' },
        },
        sprintId: null,
        updatedAt: blocked.updatedAt,
      },
    ]);
  });
});
