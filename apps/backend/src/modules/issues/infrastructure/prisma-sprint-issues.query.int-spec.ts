import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { anIssueRow } from '../testing/issue-row.js';
import { PrismaSprintIssuesQuery } from './prisma-sprint-issues.query.js';

describe('PrismaSprintIssuesQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaSprintIssuesQuery;

  const aProject = async (key = 'TKT') => {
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

  const aSprint = async (project: Awaited<ReturnType<typeof aProject>>, number = 1) => {
    const id = newId();
    await prisma.sprint.create({
      data: {
        id,
        ...project,
        number,
        name: `Sprint ${number}`,
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaSprintIssuesQuery(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('progressIssues', () => {
    it('reads the estimate and the done flag of each issue of the sprint', async () => {
      const project = await aProject();
      const sprintId = await aSprint(project);
      const done = await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 5 });
      await prisma.issue.update({
        where: { id: done },
        data: { status: 'done', completedAt: new Date('2027-01-05T10:00:00Z') },
      });
      const review = await anIssueRow(prisma, project, 2, { sprintId, storyPoints: 3 });
      await prisma.issue.update({ where: { id: review }, data: { status: 'review' } });
      await anIssueRow(prisma, project, 3, { sprintId });

      const issues = await query.progressIssues(project.projectId, sprintId);

      expect(issues).toHaveLength(3);
      expect(issues).toEqual(
        expect.arrayContaining([
          { storyPoints: 5, done: true },
          { storyPoints: 3, done: false },
          { storyPoints: null, done: false },
        ]),
      );
    });

    it('leaves out a deleted issue, an issue moved out and the issues of another sprint', async () => {
      const project = await aProject();
      const sprintId = await aSprint(project);
      const other = await aSprint(project, 2);
      await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 1 });
      await anIssueRow(prisma, project, 2, { sprintId, storyPoints: 2, deleted: true });
      await anIssueRow(prisma, project, 3, { sprintId: null, storyPoints: 3 });
      await anIssueRow(prisma, project, 4, { sprintId: other, storyPoints: 4 });

      const issues = await query.progressIssues(project.projectId, sprintId);

      expect(issues).toEqual([{ storyPoints: 1, done: false }]);
    });
  });

  describe('workIssues', () => {
    it('reads the number, current title, estimate, status, assignee, block and status change time', async () => {
      const project = await aProject();
      const sprintId = await aSprint(project);
      const userId = newId();
      await prisma.user.create({
        data: {
          id: userId,
          name: 'Борис',
          email: `boris-${userId}@example.com`,
          emailVerified: true,
          timezone: 'UTC',
        },
      });
      const busy = await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 5 });
      const changedAt = new Date('2027-01-04T11:00:00Z');
      await prisma.issue.update({
        where: { id: busy },
        data: {
          title: 'Форма входа',
          status: 'in_progress',
          assigneeId: userId,
          isBlocked: true,
          blockedReason: 'Жду доступ',
          statusChangedAt: changedAt,
        },
      });
      const free = await anIssueRow(prisma, project, 2, { sprintId });
      await prisma.issue.update({ where: { id: free }, data: { statusChangedAt: changedAt } });

      const issues = await query.workIssues(project.projectId, sprintId);

      expect(issues).toHaveLength(2);
      expect(issues).toEqual(
        expect.arrayContaining([
          {
            id: busy,
            number: 1,
            title: 'Форма входа',
            storyPoints: 5,
            status: 'in_progress',
            assigneeId: userId,
            blocked: true,
            statusChangedAt: changedAt,
          },
          {
            id: free,
            number: 2,
            title: 'Issue 2',
            storyPoints: null,
            status: 'todo',
            assigneeId: null,
            blocked: false,
            statusChangedAt: changedAt,
          },
        ]),
      );
    });

    it('leaves out a deleted issue, a backlog issue and the issues of another sprint', async () => {
      const project = await aProject();
      const sprintId = await aSprint(project);
      const other = await aSprint(project, 2);
      const kept = await anIssueRow(prisma, project, 1, { sprintId });
      await anIssueRow(prisma, project, 2, { sprintId, deleted: true });
      await anIssueRow(prisma, project, 3, { sprintId: null });
      await anIssueRow(prisma, project, 4, { sprintId: other });

      const issues = await query.workIssues(project.projectId, sprintId);

      expect(issues.map((issue) => issue.id)).toEqual([kept]);
    });
  });

  describe('issueRefs', () => {
    it('reads the number and the current title of the issues, and marks a deleted one', async () => {
      const project = await aProject();
      const kept = await anIssueRow(prisma, project, 1);
      const deleted = await anIssueRow(prisma, project, 2, { deleted: true });
      await anIssueRow(prisma, project, 3);
      await prisma.issue.update({ where: { id: deleted }, data: { title: 'Вторая' } });

      const refs = await query.issueRefs(project.projectId, [kept, deleted]);

      expect(refs).toHaveLength(2);
      expect(refs).toEqual(
        expect.arrayContaining([
          { id: kept, number: 1, title: 'Issue 1', deleted: false },
          { id: deleted, number: 2, title: 'Вторая', deleted: true },
        ]),
      );
    });

    it('does not read an issue of another project', async () => {
      const project = await aProject();
      const other = await aProject('WEB');
      const foreign = await anIssueRow(prisma, other, 1);

      expect(await query.issueRefs(project.projectId, [foreign])).toEqual([]);
    });
  });
});
