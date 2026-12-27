import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaBacklogQuery } from './prisma-backlog.query.js';

describe('PrismaBacklogQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaBacklogQuery;
  let userId: string;

  const aProject = async (key: string) => {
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

  const anIssue = (
    project: { organizationId: string; projectId: string },
    fields: { number: number; title: string; rank: string; storyPoints?: number },
  ) =>
    prisma.issue.create({
      data: {
        id: newId(),
        organizationId: project.organizationId,
        projectId: project.projectId,
        number: fields.number,
        type: 'bug',
        title: fields.title,
        status: 'backlog',
        priority: 'medium',
        storyPoints: fields.storyPoints ?? null,
        reporterId: userId,
        backlogRank: fields.rank,
        statusChangedAt: new Date(),
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaBacklogQuery(prisma);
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

  it('is empty for a new project', async () => {
    const project = await aProject('TKT');

    expect(await query.backlogIssues(project.projectId)).toEqual([]);
  });

  it('orders the issues by rank, not by title or number', async () => {
    const project = await aProject('TKT');
    await anIssue(project, { number: 1, title: 'Б', rank: 'i0000z' });
    await anIssue(project, { number: 2, title: 'А', rank: 'i00000' });
    await anIssue(project, { number: 3, title: 'В', rank: 'i0000zi' });

    const issues = await query.backlogIssues(project.projectId);

    expect(issues.map((issue) => issue.title)).toEqual(['А', 'Б', 'В']);
  });

  it('returns the fields of an issue', async () => {
    const project = await aProject('TKT');
    const stored = await anIssue(project, {
      number: 1,
      title: 'Починить',
      rank: 'i00000',
      storyPoints: 5,
    });

    expect(await query.backlogIssues(project.projectId)).toEqual([
      {
        id: stored.id,
        number: 1,
        type: 'bug',
        title: 'Починить',
        status: 'backlog',
        priority: 'medium',
        storyPoints: 5,
        blocker: null,
        assigneeId: null,
        epicId: null,
        sprintId: null,
        labelIds: [],
        hasDescription: false,
        acceptanceCriteriaCount: 0,
      },
    ]);
  });

  it('returns the assignee, the epic, both labels, the description flag and the criteria count', async () => {
    const project = await aProject('TKT');
    const epic = await anIssue(project, { number: 1, title: 'Эпик', rank: 'i00000' });
    const issue = await anIssue(project, { number: 2, title: 'Задача', rank: 'i00001' });
    const labelIds = [newId(), newId()].sort();
    for (const [index, id] of labelIds.entries()) {
      await prisma.label.create({
        data: {
          id,
          organizationId: project.organizationId,
          projectId: project.projectId,
          name: `l${index}`,
          nameKey: `l${index}`,
          color: 'blue',
        },
      });
      await prisma.issueLabel.create({
        data: { issueId: issue.id, labelId: id, organizationId: project.organizationId },
      });
    }
    await prisma.issue.update({
      where: { id: issue.id },
      data: {
        assigneeId: userId,
        parentId: epic.id,
        description: { type: 'doc', content: [] },
        acceptanceCriteria: [
          { text: 'a', done: true },
          { text: 'b', done: false },
        ],
      },
    });

    const [, view] = await query.backlogIssues(project.projectId);

    expect(view).toMatchObject({
      assigneeId: userId,
      epicId: epic.id,
      labelIds,
      hasDescription: true,
      acceptanceCriteriaCount: 2,
    });
  });

  it('reports no description after the description is cleared', async () => {
    const project = await aProject('TKT');
    const issue = await anIssue(project, { number: 1, title: 'Х', rank: 'i00000' });
    await prisma.issue.update({
      where: { id: issue.id },
      data: { description: { type: 'doc', content: [] } },
    });
    await prisma.issue.update({ where: { id: issue.id }, data: { description: Prisma.DbNull } });

    const [view] = await query.backlogIssues(project.projectId);

    expect(view?.hasDescription).toBe(false);
  });

  it('does not return the issues of another project', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB');
    await anIssue(web, { number: 1, title: 'Чужая', rank: 'i00000' });

    expect(await query.backlogIssues(tkt.projectId)).toEqual([]);
  });
});
