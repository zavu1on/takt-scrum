import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { ServerClock } from '../../../clock/server-clock.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CreateIssueUseCase } from '../application/use-cases/create-issue.use-case.js';
import { MoveIssueInBacklogUseCase } from '../application/use-cases/move-issue-in-backlog.use-case.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import { IssueTypes } from '../domain/issue-enums.js';
import { PrismaIssueNumberSequence } from './prisma-issue-number-sequence.js';
import { SystemClock } from './system-clock.js';
import { PrismaIssueActivityLog } from './prisma-issue-activity.log.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';
import { IssueActionHandlers } from '../application/issue-action-handlers.js';
import { FakeSprintScope } from '../testing/fake-sprint-scope.js';
import { FakeProjectLock } from '../testing/fake-project-lock.js';
import { anIssue } from '../testing/issue.factory.js';
import { FakeBacklogSprints } from '../testing/fake-backlog-sprints.js';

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

  const seedIssues = async (
    project: { organizationId: string; projectId: string },
    count: number,
  ) => {
    const create = new CreateIssueUseCase(
      issues,
      sequence,
      unitOfWork,
      new PrismaIssueActivityLog(prisma),
      new SystemClock(new ServerClock()),
    );
    const created = [];
    for (let index = 1; index <= count; index += 1) {
      created.push(
        await create.execute({
          organizationId: project.organizationId,
          projectId: project.projectId,
          type: IssueTypes.Task,
          title: `Issue ${index}`,
          storyPoints: null,
          reporterId: userId,
        }),
      );
    }
    return created;
  };

  const orderOf = async (projectId: string) => {
    const rows = await prisma.$queryRaw<{ number: number }[]>`
      SELECT number FROM issues WHERE project_id = ${projectId}::uuid
      ORDER BY backlog_rank COLLATE "C"`;
    return rows.map((row) => row.number);
  };

  it('finds an issue only in its own project', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB');
    const [issue] = await seedIssues(tkt, 1);

    expect((await issues.findInProject(tkt.projectId, issue!.id))?.id).toBe(issue!.id);
    expect(await issues.findInProject(web.projectId, issue!.id)).toBeNull();
    expect(await issues.findInProject(tkt.projectId, newId())).toBeNull();
  });

  it('gives the next rank after the anchor without the moved issue', async () => {
    const project = await aProject('TKT');
    const [first, second, third] = await seedIssues(project, 3);

    const next = await issues.nextBacklogRank(project.projectId, first!.rank, third!.id);
    const skipped = await issues.nextBacklogRank(project.projectId, first!.rank, second!.id);
    const none = await issues.nextBacklogRank(project.projectId, third!.rank, third!.id);

    expect(next?.toString()).toBe(second!.rank.toString());
    expect(skipped?.toString()).toBe(third!.rank.toString());
    expect(none).toBeNull();
  });

  it('gives the first rank of the project when there is no anchor', async () => {
    const project = await aProject('TKT');
    const [first, second] = await seedIssues(project, 2);

    const next = await issues.nextBacklogRank(project.projectId, null, second!.id);

    expect(next?.toString()).toBe(first!.rank.toString());
  });

  it('saves the new rank and changes the update time of the issue', async () => {
    const project = await aProject('TKT');
    const [first, second] = await seedIssues(project, 2);
    const before = await prisma.issue.findUniqueOrThrow({ where: { id: second!.id } });
    second!.moveTo(BacklogRank.between(null, first!.rank));

    await issues.updatePlacement(second!);

    const after = await prisma.issue.findUniqueOrThrow({ where: { id: second!.id } });
    expect(after.backlogRank).toBe(second!.rank.toString());
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expect(await orderOf(project.projectId)).toEqual([2, 1]);
  });

  it('rejects the same rank for two issues of a project', async () => {
    const project = await aProject('TKT');
    const [first, second] = await seedIssues(project, 2);
    second!.moveTo(first!.rank);

    await expect(issues.updatePlacement(second!)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('gives different ranks to two parallel moves after the same anchor', async () => {
    const project = await aProject('TKT');
    const [tkt1, tkt2, tkt3, tkt4] = await seedIssues(project, 4);
    const move = new MoveIssueInBacklogUseCase(
      issues,
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      new PrismaIssueActivityLog(prisma),
      new SystemClock(new ServerClock()),
      new IssueActionHandlers(),
    );
    const base = {
      organizationId: project.organizationId,
      projectId: project.projectId,
      actorUserId: userId,
    };

    await Promise.all([
      move.execute({ ...base, issueId: tkt3!.id, afterIssueId: tkt1!.id, sprintId: null }),
      move.execute({ ...base, issueId: tkt4!.id, afterIssueId: tkt1!.id, sprintId: null }),
    ]);

    const order = await orderOf(project.projectId);
    expect(order[0]).toBe(1);
    expect(order.slice(1, 3).toSorted()).toEqual([3, 4]);
    expect(order[3]).toBe(2);
    const rows = await prisma.issue.findMany({ where: { projectId: project.projectId } });
    expect(new Set(rows.map((row) => row.backlogRank)).size).toBe(4);
    const rankOf = (id: string) => rows.find((row) => row.id === id)!.backlogRank;
    expect(rankOf(tkt1!.id)).toBe(tkt1!.rank.toString());
    expect(rankOf(tkt2!.id)).toBe(tkt2!.rank.toString());
  });

  it('keeps the order when a move to the top runs together with a creation', async () => {
    const project = await aProject('TKT');
    const [, tkt2] = await seedIssues(project, 2);
    const move = new MoveIssueInBacklogUseCase(
      issues,
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      new PrismaIssueActivityLog(prisma),
      new SystemClock(new ServerClock()),
      new IssueActionHandlers(),
    );
    const create = new CreateIssueUseCase(
      issues,
      sequence,
      unitOfWork,
      new PrismaIssueActivityLog(prisma),
      new SystemClock(new ServerClock()),
    );

    await Promise.all([
      move.execute({
        organizationId: project.organizationId,
        projectId: project.projectId,
        issueId: tkt2!.id,
        afterIssueId: null,
        sprintId: null,
        actorUserId: userId,
      }),
      create.execute({
        organizationId: project.organizationId,
        projectId: project.projectId,
        type: IssueTypes.Task,
        title: 'Issue 3',
        storyPoints: null,
        reporterId: userId,
      }),
    ]);

    expect(await orderOf(project.projectId)).toEqual([2, 1, 3]);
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
    const create = new CreateIssueUseCase(
      issues,
      sequence,
      unitOfWork,
      new PrismaIssueActivityLog(prisma),
      new SystemClock(new ServerClock()),
    );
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
