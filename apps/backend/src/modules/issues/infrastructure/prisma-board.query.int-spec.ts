import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaBoardQuery } from './prisma-board.query.js';

describe('PrismaBoardQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaBoardQuery;
  let userId: string;

  type Project = { organizationId: string; projectId: string };

  const aProject = async (key: string): Promise<Project> => {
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
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: key, key, defaultSprintDays: 14 },
    });
    return { organizationId, projectId };
  };

  const aSprint = async (project: Project, number: number, status: 'planned' | 'active') => {
    const id = newId();
    await prisma.sprint.create({
      data: {
        id,
        organizationId: project.organizationId,
        projectId: project.projectId,
        number,
        name: `Sprint ${number}`,
        status,
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    return id;
  };

  const anIssue = (
    project: Project,
    fields: {
      number: number;
      rank: string;
      sprintId?: string | null;
      status?: 'backlog' | 'todo' | 'in_progress';
      deletedAt?: Date;
      type?: 'story' | 'epic';
      parentId?: string;
    },
  ) =>
    prisma.issue.create({
      data: {
        id: newId(),
        organizationId: project.organizationId,
        projectId: project.projectId,
        number: fields.number,
        type: fields.type ?? 'story',
        parentId: fields.parentId ?? null,
        title: `Issue ${fields.number}`,
        status: fields.status ?? 'todo',
        priority: 'high',
        storyPoints: 5,
        reporterId: userId,
        backlogRank: fields.rank,
        statusChangedAt: new Date(),
        sprintId: fields.sprintId ?? null,
        deletedAt: fields.deletedAt ?? null,
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaBoardQuery(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'anna',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists the issues of the sprint in the order of the sprint regardless of their statuses', async () => {
    const project = await aProject('TKT');
    const sprintId = await aSprint(project, 1, 'active');
    await anIssue(project, { number: 1, rank: 'i00001', sprintId, status: 'in_progress' });
    await anIssue(project, { number: 2, rank: 'i00002', sprintId, status: 'todo' });
    await anIssue(project, { number: 3, rank: 'i00000', sprintId, status: 'backlog' });

    const issues = await query.sprintIssues(project.projectId, sprintId);

    expect(issues.map((issue) => issue.number)).toEqual([3, 1, 2]);
  });

  it('returns the fields of an issue with its blocker, assignee and labels ordered by name', async () => {
    const project = await aProject('TKT');
    const sprintId = await aSprint(project, 1, 'active');
    const blocking = await anIssue(project, { number: 2, rank: 'i00001' });
    const issue = await anIssue(project, { number: 1, rank: 'i00000', sprintId });
    await prisma.issue.update({
      where: { id: issue.id },
      data: {
        assigneeId: userId,
        isBlocked: true,
        blockedReason: 'Ждём API',
        blockedByIssueId: blocking.id,
      },
    });
    const labels = [
      { id: newId(), name: 'frontend', nameKey: 'frontend' },
      { id: newId(), name: 'Backend', nameKey: 'backend' },
    ];
    for (const label of labels) {
      await prisma.label.create({
        data: {
          ...label,
          organizationId: project.organizationId,
          projectId: project.projectId,
          color: 'blue',
        },
      });
      await prisma.issueLabel.create({
        data: { issueId: issue.id, labelId: label.id, organizationId: project.organizationId },
      });
    }

    const [view] = await query.sprintIssues(project.projectId, sprintId);

    expect(view).toEqual({
      statusChangedAt: issue.statusChangedAt,
      id: issue.id,
      number: 1,
      type: 'story',
      title: 'Issue 1',
      status: 'todo',
      priority: 'high',
      storyPoints: 5,
      assigneeId: userId,
      epicId: null,
      blocker: {
        reason: 'Ждём API',
        blockingIssue: { id: blocking.id, number: 2, title: 'Issue 2' },
      },
      labels: [
        { id: labels[1]!.id, name: 'Backend', color: 'blue' },
        { id: labels[0]!.id, name: 'frontend', color: 'blue' },
      ],
    });
  });

  it('does not return issues of the backlog, of another sprint or of another project, or a deleted issue', async () => {
    const project = await aProject('TKT');
    const other = await aProject('WEB');
    const sprintId = await aSprint(project, 1, 'active');
    const planned = await aSprint(project, 2, 'planned');
    const otherSprint = await aSprint(other, 1, 'active');
    await anIssue(project, { number: 1, rank: 'i00000', sprintId });
    await anIssue(project, { number: 4, rank: 'i00004' });
    await anIssue(project, { number: 5, rank: 'i00005', sprintId: planned });
    await anIssue(project, { number: 6, rank: 'i00006', sprintId, deletedAt: new Date() });
    await anIssue(other, { number: 1, rank: 'i00000', sprintId: otherSprint });

    const issues = await query.sprintIssues(project.projectId, sprintId);

    expect(issues.map((issue) => issue.number)).toEqual([1]);
  });

  it('returns the id of the epic of an issue and null for an issue without an epic', async () => {
    const project = await aProject('TKT');
    const sprintId = await aSprint(project, 1, 'active');
    const epic = await anIssue(project, { number: 8, rank: 'i00008', type: 'epic' });
    await anIssue(project, { number: 1, rank: 'i00000', sprintId, parentId: epic.id });
    await anIssue(project, { number: 2, rank: 'i00001', sprintId });

    const issues = await query.sprintIssues(project.projectId, sprintId);

    expect(issues.map((issue) => issue.epicId)).toEqual([epic.id, null]);
  });

  it('returns an issue with the status backlog that was added to the sprint', async () => {
    const project = await aProject('TKT');
    const sprintId = await aSprint(project, 1, 'active');
    await anIssue(project, { number: 7, rank: 'i00000', sprintId, status: 'backlog' });

    const [view] = await query.sprintIssues(project.projectId, sprintId);

    expect(view?.status).toBe('backlog');
  });
});
