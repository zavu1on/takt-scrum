import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../../prisma/prisma.service.js';
import { newId } from '../../../../shared/domain/id.js';
import { IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import { StartSprintUseCase } from '../../../sprints/application/use-cases/start-sprint.use-case.js';
import { ActiveSprintExistsError } from '../../../sprints/domain/sprints.errors.js';
import { ProjectRepository } from '../../../projects/application/ports/project.repository.js';
import { RemoveProjectMemberUseCase } from '../../../projects/application/use-cases/remove-project-member.use-case.js';
import { anIssueRow } from '../../testing/issue-row.js';
import { PrismaIssueActivityLog } from '../../infrastructure/prisma-issue-activity.log.js';
import { PrismaIssueRepository } from '../../infrastructure/prisma-issue.repository.js';
import { PrismaLabelRepository } from '../../infrastructure/prisma-label.repository.js';
import { FakeAssigneePolicy } from '../../testing/fake-assignee-policy.js';
import { FakeSprintScope } from '../../testing/fake-sprint-scope.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { anIssue, type AnIssueOptions } from '../../testing/issue.factory.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { BlockIssueUseCase } from './block-issue.use-case.js';
import { DeleteIssueUseCase } from './delete-issue.use-case.js';
import { MoveIssueInBacklogUseCase } from './move-issue-in-backlog.use-case.js';
import { MoveIssueOnBoardUseCase } from './move-issue-on-board.use-case.js';
import { UpdateIssueUseCase } from './update-issue.use-case.js';

const LOCK_METHODS = [
  'lockBacklog',
  'findByRefForUpdate',
  'findBlockingIssueForShare',
  'findEpicForShare',
];

/**
 * Wraps the repository of one transaction. After its first lock call the transaction waits until
 * the other one made its first lock call too, so both hold one lock before they ask for the next.
 * The wait is short: a transaction that is stuck on its first lock never reaches the rendezvous.
 */
function pausedAfterFirstLock(real: IssueRepository, rendezvous: Rendezvous): IssueRepository {
  let paused = false;
  return new Proxy(real, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof property !== 'string' || !LOCK_METHODS.includes(property)) return value;
      return async (...args: unknown[]) => {
        const result = await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        if (!paused) {
          paused = true;
          await rendezvous.arrive();
        }
        return result;
      };
    },
  });
}

class Rendezvous {
  private arrived = 0;
  private release!: () => void;
  private readonly open = new Promise<void>((resolve) => (this.release = resolve));

  async arrive(): Promise<void> {
    this.arrived += 1;
    if (this.arrived === 2) this.release();
    await Promise.race([this.open, new Promise((resolve) => setTimeout(resolve, 700))]);
  }
}

/** The same pause for a lock method of an adapter that the app already holds. */
function pauseAfterNextCall<T extends object>(
  target: T,
  method: keyof T & string,
  rendezvous: Rendezvous,
) {
  const methods = target as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const original = methods[method]!.bind(target);
  return vi.spyOn(methods, method).mockImplementationOnce(async (...args) => {
    const result = await original(...args);
    await rendezvous.arrive();
    return result;
  });
}

const settle = async (...runs: Promise<unknown>[]) => {
  const results = await Promise.allSettled(runs);
  return results.map((result) => (result.status === 'fulfilled' ? null : result.reason));
};

const expectNoDeadlock = (errors: unknown[]) => {
  for (const error of errors) {
    expect(String(error)).not.toMatch(/deadlock|40P01/i);
    if (error !== null) expect((error as { code?: unknown }).code).toBeUndefined();
  }
};

describe('lock order of the issue use cases', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let real: PrismaIssueRepository;
  let unitOfWork: PrismaUnitOfWork;
  let activity: PrismaIssueActivityLog;
  let userId: string;
  const clock = new FixedClock(new Date('2026-12-15T10:00:00Z'));

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    real = new PrismaIssueRepository(prisma);
    unitOfWork = new PrismaUnitOfWork(prisma);
    activity = new PrismaIssueActivityLog(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'user',
        email: `user-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const aProject = async () => {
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
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
    await prisma.issueCounter.create({ data: { projectId, organizationId, lastNumber: 9 } });
    return { organizationId, projectId };
  };

  const store = async (
    project: { organizationId: string; projectId: string },
    number: number,
    options: AnIssueOptions = {},
  ) => {
    const issue = anIssue({
      id: newId(),
      ...project,
      number,
      rank: `i0000${number}`,
      reporterId: userId,
      ...options,
    });
    await real.add(issue);
    return issue;
  };

  const command = (project: { organizationId: string; projectId: string }) => ({
    ...project,
    projectKey: 'TKT',
    actorUserId: userId,
  });

  it('does not deadlock when a blocker is replaced while the blocking issue is deleted', async () => {
    const project = await aProject();
    const blocking = await store(project, 5);
    const blocked = await store(project, 1, {
      blocker: { reason: 'Waiting', blockingIssueId: blocking.id },
    });
    const rendezvous = new Rendezvous();
    const block = new BlockIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      unitOfWork,
      activity,
      clock,
    );
    const remove = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
    );

    const errors = await settle(
      block.execute({
        ...command(project),
        ref: 'TKT-1',
        reason: 'Waiting',
        blockingIssueId: blocking.id,
      }),
      remove.execute({ ...command(project), ref: 'TKT-5' }),
    );

    expectNoDeadlock(errors);
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: blocked.id } });
    expect(row.blockedByIssueId).toBeNull();
    expect(row.blockedReason).toBe('Waiting');
    const gone = await prisma.issue.findUniqueOrThrow({ where: { id: blocking.id } });
    expect(gone.deletedAt).not.toBeNull();
  });

  it('does not deadlock when a child of an epic is changed while the epic is deleted', async () => {
    const project = await aProject();
    const epic = await store(project, 1, { type: IssueTypes.Epic });
    const child = await store(project, 2, { epicId: epic.id });
    const rendezvous = new Rendezvous();
    const update = new UpdateIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new PrismaLabelRepository(prisma),
      new FakeAssigneePolicy(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
    );
    const remove = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
    );

    const errors = await settle(
      update.execute({ ...command(project), ref: 'TKT-2', changes: { epicId: epic.id } }),
      remove.execute({ ...command(project), ref: 'TKT-1' }),
    );

    expectNoDeadlock(errors);
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: child.id } });
    expect(row.parentId).toBeNull();
    const gone = await prisma.issue.findUniqueOrThrow({ where: { id: epic.id } });
    expect(gone.deletedAt).not.toBeNull();
  });

  it('does not deadlock when two issues that block each other are deleted together', async () => {
    const project = await aProject();
    const first = await store(project, 1);
    const second = await store(project, 2);
    await prisma.issue.update({
      where: { id: first.id },
      data: { isBlocked: true, blockedReason: 'A', blockedByIssueId: second.id },
    });
    await prisma.issue.update({
      where: { id: second.id },
      data: { isBlocked: true, blockedReason: 'B', blockedByIssueId: first.id },
    });
    const rendezvous = new Rendezvous();
    const removeFirst = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
    );
    const removeSecond = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
    );

    const errors = await settle(
      removeFirst.execute({ ...command(project), ref: 'TKT-1' }),
      removeSecond.execute({ ...command(project), ref: 'TKT-2' }),
    );

    expect(errors).toEqual([null, null]);
    const rows = await prisma.issue.findMany({ where: { projectId: project.projectId } });
    expect(rows.every((row) => row.deletedAt !== null)).toBe(true);
  });

  it('queues two moves into one sprint after the same anchor and gives them different ranks', async () => {
    const project = await aProject();
    const sprintId = newId();
    await prisma.sprint.create({
      data: {
        id: sprintId,
        organizationId: project.organizationId,
        projectId: project.projectId,
        number: 1,
        name: 'Спринт 1',
        status: 'planned',
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    const anchor = await store(project, 1);
    const second = await store(project, 2);
    const third = await store(project, 3);
    await prisma.issue.update({ where: { id: anchor.id }, data: { sprintId } });
    const sprints = new FakeBacklogSprints();
    sprints.add(project.projectId, {
      id: sprintId,
      number: 1,
      name: 'Спринт 1',
      status: 'planned',
      goal: null,
      committedPoints: null,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    });
    const move = new MoveIssueInBacklogUseCase(
      real,
      sprints,
      new FakeSprintScope(),
      unitOfWork,
      activity,
      new FixedClock(new Date('2027-01-05T10:00:00Z')),
    );

    const errors = await settle(
      move.execute({
        ...project,
        issueId: second.id,
        sprintId,
        afterIssueId: anchor.id,
        actorUserId: userId,
      }),
      move.execute({
        ...project,
        issueId: third.id,
        sprintId,
        afterIssueId: anchor.id,
        actorUserId: userId,
      }),
    );

    expect(errors).toEqual([null, null]);
    const rows = await prisma.issue.findMany({
      where: { projectId: project.projectId },
      orderBy: { number: 'asc' },
    });
    expect(rows.every((row) => row.sprintId === sprintId)).toBe(true);
    expect(new Set(rows.map((row) => row.backlogRank)).size).toBe(3);
    const ordered = [...rows].sort((a, b) => (a.backlogRank < b.backlogRank ? -1 : 1));
    expect(ordered[0]!.id).toBe(anchor.id);
  });

  it('does not deadlock when an issue moves on the board while its assignee is removed from the project', async () => {
    const project = await aProject();
    const aMember = async (projectRole: 'lead' | 'member') => {
      const memberId = newId();
      await prisma.user.create({
        data: {
          id: memberId,
          name: projectRole,
          email: `${projectRole}-${memberId}@example.com`,
          emailVerified: true,
          timezone: 'UTC',
        },
      });
      const membershipId = newId();
      await prisma.membership.create({
        data: {
          id: membershipId,
          organizationId: project.organizationId,
          userId: memberId,
          role: projectRole === 'lead' ? 'owner' : 'member',
          joinedAt: new Date('2026-12-01T00:00:00Z'),
        },
      });
      await prisma.projectMember.create({
        data: { id: newId(), ...project, membershipId, role: projectRole },
      });
      return { userId: memberId, membershipId };
    };
    const lead = await aMember('lead');
    const assignee = await aMember('member');
    const sprintId = newId();
    await prisma.sprint.create({
      data: {
        id: sprintId,
        ...project,
        number: 1,
        name: 'Sprint 1',
        status: 'active',
        startDate: new Date('2027-01-04'),
        endDate: new Date('2027-01-17'),
      },
    });
    const issueId = await anIssueRow(prisma, project, 1, { sprintId });
    await prisma.issue.update({ where: { id: issueId }, data: { assigneeId: assignee.userId } });
    const rendezvous = new Rendezvous();
    const spies = [
      pauseAfterNextCall(app.get(IssueRepository), 'findByRefForUpdate', rendezvous),
      pauseAfterNextCall(app.get(ProjectRepository), 'findByKeyForUpdate', rendezvous),
    ];

    const errors = await settle(
      app.get(MoveIssueOnBoardUseCase).execute({
        ...command(project),
        ref: 'TKT-1',
        status: IssueStatuses.InProgress,
      }),
      app.get(RemoveProjectMemberUseCase).execute({
        organizationId: project.organizationId,
        actorMembershipId: lead.membershipId,
        actorUserId: lead.userId,
        key: 'TKT',
        membershipId: assignee.membershipId,
      }),
    );
    for (const spy of spies) spy.mockRestore();

    expect(errors).toEqual([null, null]);
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: issueId } });
    expect(row.status).toBe('in_progress');
    expect(row.assigneeId).toBeNull();
  });

  describe('starting a sprint', () => {
    const aSprintOf = async (
      project: { organizationId: string; projectId: string },
      number: number,
    ) => {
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

    const startCommand = (
      project: { organizationId: string; projectId: string },
      sprintId: string,
    ) => ({
      ...project,
      sprintId,
      goal: 'Ship it',
      startDate: '2027-02-01',
      endDate: '2027-02-14',
    });

    it('lets one of two concurrent starts of different sprints win and refuses the other', async () => {
      const project = await aProject();
      const first = await aSprintOf(project, 1);
      const second = await aSprintOf(project, 2);
      await anIssueRow(prisma, project, 1, { sprintId: first, storyPoints: 3 });
      await anIssueRow(prisma, project, 2, { sprintId: second, storyPoints: 5 });
      const start = app.get(StartSprintUseCase);

      const errors = await settle(
        start.execute(startCommand(project, first)),
        start.execute(startCommand(project, second)),
      );

      expect(errors.filter((error) => error === null)).toHaveLength(1);
      const refused = errors.find((error) => error !== null);
      expect(refused).toBeInstanceOf(ActiveSprintExistsError);
      expect(await prisma.sprint.count({ where: { ...project, status: 'active' } })).toBe(1);
    });

    it('puts a move that runs alongside a start either into the commitment or into the scope history', async () => {
      const start = app.get(StartSprintUseCase);
      const move = app.get(MoveIssueInBacklogUseCase);
      const outcomes = new Set<string>();

      for (let attempt = 0; attempt < 6; attempt += 1) {
        const project = await aProject();
        const sprintId = await aSprintOf(project, 1);
        await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 3 });
        const moving = await anIssueRow(prisma, project, 2, { storyPoints: 5 });

        const errors = await settle(
          start.execute(startCommand(project, sprintId)),
          move.execute({
            ...project,
            issueId: moving,
            sprintId,
            afterIssueId: null,
            actorUserId: userId,
          }),
        );

        expectNoDeadlock(errors);
        expect(errors).toEqual([null, null]);
        const sprint = await prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });
        const issue = await prisma.issue.findUniqueOrThrow({ where: { id: moving } });
        const link = await prisma.sprintIssue.findUniqueOrThrow({
          where: { sprintId_issueId: { sprintId, issueId: moving } },
        });
        const added = await prisma.sprintScopeChange.count({
          where: { sprintId, issueId: moving, kind: 'added' },
        });
        const inCommitment = link.committed;
        outcomes.add(inCommitment ? 'moved before the start' : 'added after the start');
        expect({
          issueSprintId: issue.sprintId,
          committedPoints: sprint.committedPoints,
          addedChanges: added,
        }).toEqual({
          issueSprintId: sprintId,
          committedPoints: inCommitment ? 8 : 3,
          addedChanges: inCommitment ? 0 : 1,
        });
      }
      expect(outcomes.size).toBeGreaterThan(0);
    });

    it('puts an estimate change that runs alongside a start either into the snapshot or into the scope history', async () => {
      const start = app.get(StartSprintUseCase);
      const update = app.get(UpdateIssueUseCase);
      const outcomes = new Set<string>();

      for (let attempt = 0; attempt < 6; attempt += 1) {
        const project = await aProject();
        const sprintId = await aSprintOf(project, 1);
        await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 5 });
        const changing = await anIssueRow(prisma, project, 2, { sprintId, storyPoints: 3 });

        const errors = await settle(
          start.execute(startCommand(project, sprintId)),
          update.execute({
            ...command(project),
            ref: 'TKT-2',
            changes: { storyPoints: 8 },
          }),
        );

        expectNoDeadlock(errors);
        expect(errors).toEqual([null, null]);
        const sprint = await prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });
        const link = await prisma.sprintIssue.findUniqueOrThrow({
          where: { sprintId_issueId: { sprintId, issueId: changing } },
        });
        const changes = await prisma.sprintScopeChange.findMany({
          where: { sprintId, issueId: changing },
        });
        const issue = await prisma.issue.findUniqueOrThrow({ where: { id: changing } });
        expect(issue.storyPoints).toBe(8);
        const inSnapshot = sprint.committedPoints === 13;
        outcomes.add(inSnapshot ? 'snapshot' : 'history');
        expect({
          committedPoints: sprint.committedPoints,
          pointsAtAdd: link.pointsAtAdd,
          changes: changes.map(({ kind, pointsBefore, pointsAfter, actorId }) => ({
            kind,
            pointsBefore,
            pointsAfter,
            actorId,
          })),
        }).toEqual(
          inSnapshot
            ? { committedPoints: 13, pointsAtAdd: 8, changes: [] }
            : {
                committedPoints: 8,
                pointsAtAdd: 3,
                changes: [
                  { kind: 'estimate_changed', pointsBefore: 3, pointsAfter: 8, actorId: userId },
                ],
              },
        );
      }
      expect(outcomes.size).toBeGreaterThan(0);
    });

    it('answers two concurrent moves of one issue out of the active sprint and records one removal', async () => {
      const start = app.get(StartSprintUseCase);
      const move = app.get(MoveIssueInBacklogUseCase);
      const project = await aProject();
      const sprintId = await aSprintOf(project, 1);
      const leaving = await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 3 });
      await start.execute(startCommand(project, sprintId));
      const toBacklog = () =>
        move.execute({
          ...project,
          issueId: leaving,
          sprintId: null,
          afterIssueId: null,
          actorUserId: userId,
        });

      const errors = await settle(toBacklog(), toBacklog());

      expectNoDeadlock(errors);
      expect(errors).toEqual([null, null]);
      expect(
        await prisma.sprintScopeChange.count({
          where: { sprintId, issueId: leaving, kind: 'removed' },
        }),
      ).toBe(1);
      const link = await prisma.sprintIssue.findUniqueOrThrow({
        where: { sprintId_issueId: { sprintId, issueId: leaving } },
      });
      expect(link.outcome).toBe('removed');
    });
  });
});
