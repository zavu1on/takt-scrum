import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CreateIssueUseCase } from '../application/use-cases/create-issue.use-case.js';
import { IssueTypes } from '../domain/issue-enums.js';
import { PrismaIssueNumberSequence } from './prisma-issue-number-sequence.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';
import { anIssue } from '../testing/issue.factory.js';

describe('PrismaIssueNumberSequence and PrismaIssueRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sequence: PrismaIssueNumberSequence;
  let issues: PrismaIssueRepository;
  let unitOfWork: PrismaUnitOfWork;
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

  const store = (
    project: { organizationId: string; projectId: string },
    number: number,
    rank: string,
  ) =>
    issues.add(
      anIssue({
        id: newId(),
        organizationId: project.organizationId,
        projectId: project.projectId,
        number,
        rank,
        reporterId: userId,
      }),
    );

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    sequence = new PrismaIssueNumberSequence(prisma);
    issues = new PrismaIssueRepository(prisma);
    unitOfWork = new PrismaUnitOfWork(prisma);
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

  it('gives the numbers 1, 2 and 3 in order', async () => {
    const project = await aProject('TKT');

    const numbers = [
      await sequence.next(project.organizationId, project.projectId),
      await sequence.next(project.organizationId, project.projectId),
      await sequence.next(project.organizationId, project.projectId),
    ];

    expect(numbers).toEqual([1, 2, 3]);
  });

  it('numbers the projects independently', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB');
    await sequence.next(tkt.organizationId, tkt.projectId);
    await sequence.next(tkt.organizationId, tkt.projectId);

    expect(await sequence.next(web.organizationId, web.projectId)).toBe(1);
    expect(await sequence.next(tkt.organizationId, tkt.projectId)).toBe(3);
  });

  it('gives different numbers and ranks in order to two parallel creations', async () => {
    const project = await aProject('TKT');
    await store(project, await sequence.next(project.organizationId, project.projectId), 'i00000');
    const create = new CreateIssueUseCase(issues, sequence, unitOfWork);
    const command = {
      organizationId: project.organizationId,
      projectId: project.projectId,
      type: IssueTypes.Task,
      storyPoints: null,
      reporterId: userId,
    };

    const [first, second] = await Promise.all([
      create.execute({ ...command, title: 'A' }),
      create.execute({ ...command, title: 'B' }),
    ]);

    expect([first.number, second.number].toSorted()).toEqual([2, 3]);
    const stored = await prisma.issue.findMany({ where: { projectId: project.projectId } });
    const byNumber = stored.toSorted((a, b) => a.number - b.number);
    expect(byNumber.map((row) => row.number)).toEqual([1, 2, 3]);
    expect(byNumber[0]!.backlogRank < byNumber[1]!.backlogRank).toBe(true);
    expect(byNumber[1]!.backlogRank < byNumber[2]!.backlogRank).toBe(true);
  });

  it('has no last rank in a project without issues', async () => {
    const project = await aProject('TKT');

    expect(await issues.lastBacklogRank(project.projectId)).toBeNull();
  });

  it('finds the last rank among ranks of different length by character code', async () => {
    const project = await aProject('TKT');
    await store(project, 1, 'i00000');
    await store(project, 2, 'i0000zi');
    await store(project, 3, 'i0000z');
    await store(project, 4, 'a00000');

    const last = await issues.lastBacklogRank(project.projectId);

    expect(last?.toString()).toBe('i0000zi');
  });

  it('saves every field of an issue', async () => {
    const project = await aProject('TKT');

    await store(project, 1, 'i00000');

    const row = await prisma.issue.findFirstOrThrow({ where: { projectId: project.projectId } });
    expect(row).toMatchObject({
      number: 1,
      type: 'task',
      title: 'Настроить CI',
      status: 'backlog',
      priority: 'medium',
      storyPoints: null,
      reporterId: userId,
      backlogRank: 'i00000',
    });
  });
});
