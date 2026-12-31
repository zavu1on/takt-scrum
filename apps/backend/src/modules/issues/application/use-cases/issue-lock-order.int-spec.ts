import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../../test/create-test-app.js';
import { expectNoDeadlock, holdUntilBlocking, settle } from '../../../../../test/lock-order.js';
import { IssueNotFoundError, IssueNotOnBoardError } from '../../domain/issues.errors.js';
import { PrismaUnitOfWork } from '../../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../../prisma/prisma.service.js';
import { ServerClock } from '../../../../clock/server-clock.js';
import { newId } from '../../../../shared/domain/id.js';
import { IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import { SprintRepository } from '../../../sprints/application/ports/sprint.repository.js';
import { CompleteSprintUseCase } from '../../../sprints/application/use-cases/complete-sprint.use-case.js';
import { PlanSprintUseCase } from '../../../sprints/application/use-cases/plan-sprint.use-case.js';
import { StartSprintUseCase } from '../../../sprints/application/use-cases/start-sprint.use-case.js';
import {
  ActiveSprintExistsError,
  SprintNotActiveError,
} from '../../../sprints/domain/sprints.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { PulseRecalculationQueue } from '../../../pulse/application/ports/pulse-recalculation-queue.js';
import { SavedPulses } from '../../../pulse/application/ports/saved-pulses.js';
import type { RecordingPulseRecalculationQueue } from '../../../pulse/testing/recording-pulse-recalculation-queue.js';
import { ProjectRepository } from '../../../projects/application/ports/project.repository.js';
import { MarkAllNotificationsReadUseCase } from '../../../notifications/application/use-cases/mark-all-notifications-read.use-case.js';
import { RemoveProjectMemberUseCase } from '../../../projects/application/use-cases/remove-project-member.use-case.js';
import { ChangeProjectMemberUseCase } from '../../../projects/application/use-cases/change-project-member.use-case.js';
import { LeaveOrganizationUseCase } from '../../../organizations/application/use-cases/leave-organization.use-case.js';
import { ProjectRoles } from '../../../projects/domain/project-roles.js';
import { anIssueRow } from '../../testing/issue-row.js';
import { PrismaIssueActivityLog } from '../../infrastructure/prisma-issue-activity.log.js';
import { PrismaIssueRepository } from '../../infrastructure/prisma-issue.repository.js';
import { PrismaLabelRepository } from '../../infrastructure/prisma-label.repository.js';
import { FakeAssigneePolicy } from '../../testing/fake-assignee-policy.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FakeSprintScope } from '../../testing/fake-sprint-scope.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { anIssue, type AnIssueOptions } from '../../testing/issue.factory.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { AddCommentUseCase } from './add-comment.use-case.js';
import { BlockIssueUseCase } from './block-issue.use-case.js';
import { DeleteIssueUseCase } from './delete-issue.use-case.js';
import { MoveIssueInBacklogUseCase } from './move-issue-in-backlog.use-case.js';
import { MoveIssueOnBoardUseCase } from './move-issue-on-board.use-case.js';
import { UnblockIssueUseCase } from './unblock-issue.use-case.js';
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

/** Resolves when another backend waits for a lock of one of `pids`. @returns its pid */
async function waiterOn(prisma: PrismaService, ...pids: number[]): Promise<number> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const rows = await prisma.$queryRaw<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE pg_blocking_pids(pid) && ${pids}::int[] AND NOT pid = ANY(${pids}::int[])`;
    if (rows.length > 0) return rows[0]!.pid;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('No transaction waits for the lock');
}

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

  const aMember = async (
    project: { organizationId: string; projectId: string },
    projectRole: 'lead' | 'member',
  ) => {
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
      new FakeProjectLock(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
    );
    const remove = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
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
      new FakeProjectLock(),
      new PrismaLabelRepository(prisma),
      new FakeAssigneePolicy(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
    );
    const remove = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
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
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
    );
    const removeSecond = new DeleteIssueUseCase(
      pausedAfterFirstLock(real, rendezvous),
      new FakeProjectLock(),
      new FakeBacklogSprints(),
      new FakeSprintScope(),
      unitOfWork,
      activity,
      clock,
      new IssueActionHandlers(),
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
      new FakeProjectLock(),
      sprints,
      new FakeSprintScope(),
      unitOfWork,
      activity,
      new FixedClock(new Date('2027-01-05T10:00:00Z')),
      new IssueActionHandlers(),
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
    const lead = await aMember(project, 'lead');
    const assignee = await aMember(project, 'member');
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

  it('recalculates the Pulse only after a board move and the removal of its assignee have committed', async () => {
    const project = await aProject();
    const lead = await aMember(project, 'lead');
    const assignee = await aMember(project, 'member');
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
    const savedPulses = app.get(SavedPulses);
    const markChanged = savedPulses.markChanged.bind(savedPulses);
    const seenByOthers: string[] = [];
    const spy = vi.spyOn(savedPulses, 'markChanged').mockImplementation(async (...args) => {
      // The root client, not the transaction: it sees the new status only after the commit.
      const [row] = await prisma.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status FROM issues WHERE id = ${issueId}::uuid`;
      seenByOthers.push(row!.status);
      await markChanged(...args);
    });
    // Holds the move with its locks until the removal waits for one of them.
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

    const move = app.get(MoveIssueOnBoardUseCase).execute({
      ...command(project),
      ref: 'TKT-1',
      status: IssueStatuses.InProgress,
    });
    await hold.reached;
    const removal = app.get(RemoveProjectMemberUseCase).execute({
      organizationId: project.organizationId,
      actorMembershipId: lead.membershipId,
      actorUserId: lead.userId,
      key: 'TKT',
      membershipId: assignee.membershipId,
    });
    const errors = await settle(move, removal);
    hold.restore();
    spy.mockRestore();

    expect(hold.blockedOther).toBe(true);
    expect(errors).toEqual([null, null]);
    // One recalculation for each of the two actions, and none inside a transaction of theirs.
    expect(seenByOthers).toEqual(['in_progress', 'in_progress']);
    const queue = app.get(PulseRecalculationQueue) as RecordingPulseRecalculationQueue;
    expect(queue.take(sprintId)).toHaveLength(2);
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: issueId } });
    expect(row.status).toBe('in_progress');
    expect(row.assigneeId).toBeNull();
  });

  it('does not deadlock when an issue is blocked while its assignee is removed from the project', async () => {
    const project = await aProject();
    const lead = await aMember(project, 'lead');
    const assignee = await aMember(project, 'member');
    const issueId = await anIssueRow(prisma, project, 1);
    await prisma.issue.update({ where: { id: issueId }, data: { assigneeId: assignee.userId } });
    const rendezvous = new Rendezvous();
    const spies = [
      pauseAfterNextCall(app.get(IssueRepository), 'findByRefForUpdate', rendezvous),
      pauseAfterNextCall(app.get(ProjectRepository), 'findByKeyForUpdate', rendezvous),
    ];

    const errors = await settle(
      app.get(BlockIssueUseCase).execute({
        ...command(project),
        ref: 'TKT-1',
        reason: 'Ждём доступ',
        blockingIssueId: null,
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
    expect(row).toMatchObject({
      isBlocked: true,
      blockedReason: 'Ждём доступ',
      assigneeId: null,
    });
  });

  describe('while the assignee of the issue loses the right to be one', () => {
    /** `TKT-1` in `todo` with Boris as the assignee, and the lead who takes the right away. */
    const anAssignedIssue = async () => {
      const project = await aProject();
      const lead = await aMember(project, 'lead');
      const assignee = await aMember(project, 'member');
      const issueId = await anIssueRow(prisma, project, 1);
      await prisma.issue.update({ where: { id: issueId }, data: { assigneeId: assignee.userId } });
      const member = {
        organizationId: project.organizationId,
        actorMembershipId: lead.membershipId,
        actorUserId: lead.userId,
        key: 'TKT',
        membershipId: assignee.membershipId,
      };
      return { project, assignee, member, issueId };
    };

    /**
     * Runs the change of the issue and the loss of the right so that each of them stops after its
     * first lock and then goes on. @returns the errors of the two
     */
    const together = async (
      change: () => Promise<unknown>,
      loss: () => Promise<unknown>,
      lossLock: 'findByKeyForUpdate' | 'findByMembershipsForUpdate' = 'findByKeyForUpdate',
    ) => {
      const rendezvous = new Rendezvous();
      const spies = [
        pauseAfterNextCall(app.get(IssueRepository), 'findByRefForUpdate', rendezvous),
        pauseAfterNextCall(app.get(ProjectRepository), lossLock, rendezvous),
      ];
      const errors = await settle(change(), loss());
      for (const spy of spies) spy.mockRestore();
      return errors;
    };

    const issueRow = (id: string) => prisma.issue.findUniqueOrThrow({ where: { id } });

    const update = (
      project: { organizationId: string; projectId: string },
      changes: { title?: string; status?: IssueStatuses },
    ) => app.get(UpdateIssueUseCase).execute({ ...command(project), ref: 'TKT-1', changes });

    it('does not deadlock when the title changes while the assignee is removed from the project', async () => {
      const { project, member, issueId } = await anAssignedIssue();

      const errors = await together(
        () => update(project, { title: 'Форма входа' }),
        () => app.get(RemoveProjectMemberUseCase).execute(member),
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ title: 'Форма входа', assigneeId: null });
    });

    it('does not deadlock when the status changes while the assignee becomes a Viewer', async () => {
      const { project, member, issueId } = await anAssignedIssue();

      const errors = await together(
        () => update(project, { status: IssueStatuses.InProgress }),
        () => app.get(ChangeProjectMemberUseCase).execute({ ...member, role: ProjectRoles.Viewer }),
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ status: 'in_progress', assigneeId: null });
    });

    it('does not deadlock when the status changes while the assignee leaves the organization', async () => {
      const { project, assignee, issueId } = await anAssignedIssue();

      // The lock of the organization row does not meet the change; the locks of the projects do.
      const errors = await together(
        () => update(project, { status: IssueStatuses.InProgress }),
        () =>
          app.get(LeaveOrganizationUseCase).execute({
            organizationId: project.organizationId,
            membershipId: assignee.membershipId,
          }),
        'findByMembershipsForUpdate',
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ status: 'in_progress', assigneeId: null });
    });

    it('does not deadlock when the issue is unblocked while the assignee is removed from the project', async () => {
      const { project, member, issueId } = await anAssignedIssue();
      await prisma.issue.update({
        where: { id: issueId },
        data: { isBlocked: true, blockedReason: 'Ждём доступ' },
      });

      const errors = await together(
        () => app.get(UnblockIssueUseCase).execute({ ...command(project), ref: 'TKT-1' }),
        () => app.get(RemoveProjectMemberUseCase).execute(member),
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ isBlocked: false, assigneeId: null });
    });

    it('does not deadlock when the issue is deleted while the assignee is removed from the project', async () => {
      const { project, member, issueId } = await anAssignedIssue();

      const errors = await together(
        () => app.get(DeleteIssueUseCase).execute({ ...command(project), ref: 'TKT-1' }),
        () => app.get(RemoveProjectMemberUseCase).execute(member),
      );

      expect(errors).toEqual([null, null]);
      expect((await issueRow(issueId)).deletedAt).not.toBeNull();
      expect(
        await prisma.projectMember.count({
          where: { projectId: project.projectId, membershipId: member.membershipId },
        }),
      ).toBe(0);
    });

    it('does not deadlock when a sprint starts while the assignee of its issues is removed from the project', async () => {
      const { project, assignee, member, issueId } = await anAssignedIssue();
      const sprintId = newId();
      await prisma.sprint.create({
        data: {
          id: sprintId,
          ...project,
          number: 1,
          name: 'Sprint 1',
          startDate: new Date('2027-01-04'),
          endDate: new Date('2027-01-17'),
        },
      });
      const laterId = await anIssueRow(prisma, project, 2, { sprintId });
      await prisma.issue.update({ where: { id: laterId }, data: { assigneeId: assignee.userId } });
      // The start locks the issues by rank and the removal by id, so the two orders are opposite.
      await prisma.issue.update({
        where: { id: issueId },
        data: { sprintId, backlogRank: 'i00003' },
      });
      expect(issueId < laterId).toBe(true);

      // A third transaction holds the first issue by rank, so the start queues for it first.
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      let held!: (pid: number) => void;
      const holding = new Promise<number>((resolve) => (held = resolve));
      const blocker = prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid FROM issues WHERE id = ${laterId}::uuid FOR UPDATE`;
        held(row!.pid);
        await released;
      });
      const blockerPid = await holding;

      const start = app.get(StartSprintUseCase).execute({
        ...project,
        sprintId,
        goal: 'Ship it',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      const startPid = await waiterOn(prisma, blockerPid);
      const removal = app.get(RemoveProjectMemberUseCase).execute(member);
      await waiterOn(prisma, startPid);
      release();
      const errors = await settle(start, removal, blocker);

      expect(errors).toEqual([null, null, null]);
      const sprint = await prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });
      expect(sprint.status).toBe('active');
      expect(await issueRow(issueId)).toMatchObject({ sprintId, assigneeId: null });
      expect(await issueRow(laterId)).toMatchObject({ sprintId, assigneeId: null });
    });

    /** Starts `Sprint 1` of the project with `TKT-n` in it. */
    const startSprintWith = async (
      project: { organizationId: string; projectId: string },
      issueId: string,
    ) => {
      const sprintId = newId();
      await prisma.sprint.create({
        data: {
          id: sprintId,
          ...project,
          number: 1,
          name: 'Sprint 1',
          startDate: new Date('2027-01-04'),
          endDate: new Date('2027-01-17'),
        },
      });
      await prisma.issue.update({ where: { id: issueId }, data: { sprintId } });
      await app.get(StartSprintUseCase).execute({
        ...project,
        sprintId,
        goal: 'Ship it',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      return sprintId;
    };

    const move = (
      project: { organizationId: string; projectId: string },
      issueId: string,
      sprintId: string | null,
    ) =>
      app
        .get(MoveIssueInBacklogUseCase)
        .execute({ ...project, issueId, sprintId, afterIssueId: null, actorUserId: userId });

    it('does not deadlock when the issue moves into the active sprint while the assignee is removed from the project', async () => {
      const { project, member, issueId } = await anAssignedIssue();
      const sprintId = await startSprintWith(project, await anIssueRow(prisma, project, 2));

      const errors = await together(
        () => move(project, issueId, sprintId),
        () => app.get(RemoveProjectMemberUseCase).execute(member),
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ sprintId, assigneeId: null });
    });

    it('does not deadlock when the issue leaves the active sprint while the assignee is removed from the project', async () => {
      const { project, member, issueId } = await anAssignedIssue();
      await startSprintWith(project, issueId);

      const errors = await together(
        () => move(project, issueId, null),
        () => app.get(RemoveProjectMemberUseCase).execute(member),
      );

      expect(errors).toEqual([null, null]);
      expect(await issueRow(issueId)).toMatchObject({ sprintId: null, assigneeId: null });
    });
  });

  it('refuses a comment that waited for the deletion of its issue and notifies nobody', async () => {
    const project = await aProject();
    const assignee = await aMember(project, 'member');
    const issueId = await anIssueRow(prisma, project, 1);
    await prisma.issue.update({ where: { id: issueId }, data: { assigneeId: assignee.userId } });
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

    const removal = app.get(DeleteIssueUseCase).execute({ ...command(project), ref: 'TKT-1' });
    await hold.reached;
    const comment = app.get(AddCommentUseCase).execute({
      organizationId: project.organizationId,
      projectId: project.projectId,
      projectKey: 'TKT',
      ref: 'TKT-1',
      authorId: userId,
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }],
      },
    });
    const errors = await settle(removal, comment);
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(errors[0]).toBeNull();
    expect(errors[1]).toBeInstanceOf(IssueNotFoundError);
    expect(await prisma.comment.count({ where: { issueId } })).toBe(0);
    expect(await prisma.notification.count({ where: { entityId: issueId } })).toBe(0);
  });

  it('does not deadlock when an issue is deleted while its notifications are all marked as read', async () => {
    const project = await aProject();
    const reader = await aMember(project, 'member');
    const issueId = await anIssueRow(prisma, project, 1);
    const [first, second, third] = [newId(), newId(), newId()];
    // Stored newest first, so a deletion without its own order would lock them against the ids.
    for (const id of [third, second, first]) {
      await prisma.notification.create({
        data: {
          id,
          ...project,
          userId: reader.userId,
          actorId: userId,
          type: 'issue_assigned',
          entityType: 'issue',
          entityId: issueId,
          payload: {},
          createdAt: clock.now(),
        },
      });
    }
    const stored = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM notifications WHERE entity_id = ${issueId}::uuid ORDER BY ctid`;
    expect(stored.map((row) => row.id)).toEqual([third, second, first]);

    // A third transaction holds the middle row, so both changes stop halfway through their locks.
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: (pid: number) => void;
    const holding = new Promise<number>((resolve) => (held = resolve));
    const blocker = prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ pid: number }[]>`
        SELECT pg_backend_pid() AS pid FROM notifications WHERE id = ${second}::uuid FOR UPDATE`;
      held(row!.pid);
      await released;
    });
    const blockerPid = await holding;

    const readAll = app.get(MarkAllNotificationsReadUseCase).execute({
      organizationId: project.organizationId,
      membershipId: reader.membershipId,
      userId: reader.userId,
      through: third,
    });
    const readAllPid = await waiterOn(prisma, blockerPid);
    const removal = app.get(DeleteIssueUseCase).execute({ ...command(project), ref: 'TKT-1' });
    await waiterOn(prisma, blockerPid, readAllPid);
    release();
    const errors = await settle(readAll, removal, blocker);

    expect(errors).toEqual([null, null, null]);
    expect(await prisma.notification.count({ where: { entityId: issueId } })).toBe(0);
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

  describe('completing a sprint', () => {
    type Project = Awaited<ReturnType<typeof aProject>>;

    /** A started sprint with `TKT-n` for each entry, which gives the estimate and the status. */
    const anActiveSprint = async (
      project: Project,
      ...issues: { storyPoints: number; status?: IssueStatuses; assigneeId?: string }[]
    ) => {
      const sprint = await app.get(PlanSprintUseCase).execute({
        ...project,
        name: 'Sprint 1',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      const ids: string[] = [];
      for (const [index, { storyPoints }] of issues.entries()) {
        ids.push(
          await anIssueRow(prisma, project, index + 1, { sprintId: sprint.id, storyPoints }),
        );
      }
      await app.get(StartSprintUseCase).execute({
        ...project,
        sprintId: sprint.id,
        goal: 'Ship it',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      for (const [index, { status, assigneeId }] of issues.entries()) {
        await prisma.issue.update({
          where: { id: ids[index]! },
          data: {
            status: status ?? IssueStatuses.Todo,
            completedAt: status === IssueStatuses.Done ? new Date() : null,
            assigneeId: assigneeId ?? null,
          },
        });
      }
      return { sprintId: sprint.id, ids };
    };

    const complete = (
      project: Project,
      sprintId: string,
      openIssuesTo: 'backlog' | 'next_sprint',
    ) =>
      app.get(CompleteSprintUseCase).execute({
        ...project,
        projectKey: 'TKT',
        membershipId: actorMembershipId,
        sprintLengthDays: 14,
        sprintId,
        ...(openIssuesTo === 'backlog'
          ? { openIssuesTo }
          : { openIssuesTo, newSprintName: 'Sprint 2' }),
      });

    let actorMembershipId: string;
    let actorUserId: string;
    let project: Project;

    beforeEach(async () => {
      project = await aProject();
      // The dates of a new sprint are read in the time zone of the organization of the member.
      ({ membershipId: actorMembershipId, userId: actorUserId } = await aMember(project, 'lead'));
    });

    const sprintRow = (id: string) => prisma.sprint.findUniqueOrThrow({ where: { id } });
    const issueRow = (id: string) => prisma.issue.findUniqueOrThrow({ where: { id } });
    const outcomeOf = async (sprintId: string, issueId: string) =>
      (
        await prisma.sprintIssue.findUniqueOrThrow({
          where: { sprintId_issueId: { sprintId, issueId } },
        })
      ).outcome;

    it('lets one of two completions of a sprint win and creates one new sprint', async () => {
      const { sprintId } = await anActiveSprint(project, { storyPoints: 3 });
      const hold = holdUntilBlocking(prisma, app.get(SprintRepository), 'findInProjectForUpdate');

      const first = complete(project, sprintId, 'next_sprint');
      await hold.reached;
      const errors = await settle(first, complete(project, sprintId, 'next_sprint'));
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors[0]).toBeNull();
      expect(errors[1]).toBeInstanceOf(SprintNotActiveError);
      expect(await prisma.sprint.count({ where: { ...project, status: 'planned' } })).toBe(1);
      expect(await prisma.sprint.count({ where: project })).toBe(2);
    });

    const moveToDone = () =>
      app.get(MoveIssueOnBoardUseCase).execute({
        ...project,
        projectKey: 'TKT',
        actorUserId,
        ref: 'TKT-1',
        status: IssueStatuses.Done,
      });

    it('counts a card that moves to done before the completion reads it', async () => {
      const { sprintId, ids } = await anActiveSprint(project, {
        storyPoints: 3,
        status: IssueStatuses.Review,
      });
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

      const move = moveToDone();
      await hold.reached;
      const errors = await settle(move, complete(project, sprintId, 'backlog'));
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors).toEqual([null, null]);
      expect((await sprintRow(sprintId)).completedPoints).toBe(3);
      expect(await outcomeOf(sprintId, ids[0]!)).toBe('done');
      expect((await issueRow(ids[0]!)).sprintId).toBe(sprintId);
    });

    it('refuses a move to done that waits for the completion', async () => {
      const { sprintId, ids } = await anActiveSprint(project, {
        storyPoints: 3,
        status: IssueStatuses.Review,
      });
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

      const completion = complete(project, sprintId, 'backlog');
      await hold.reached;
      const errors = await settle(completion, moveToDone());
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors[0]).toBeNull();
      expect(errors[1]).toBeInstanceOf(IssueNotOnBoardError);
      expect((await sprintRow(sprintId)).completedPoints).toBe(0);
      expect(await outcomeOf(sprintId, ids[0]!)).toBe('carried_over');
      expect(await issueRow(ids[0]!)).toMatchObject({ sprintId: null, status: 'review' });
    });

    const raiseEstimate = () =>
      app.get(UpdateIssueUseCase).execute({
        ...project,
        projectKey: 'TKT',
        actorUserId,
        ref: 'TKT-1',
        changes: { storyPoints: 8 },
      });

    const estimateLog = async (sprintId: string) =>
      (await prisma.sprintScopeChange.findMany({ where: { sprintId } })).map(
        ({ kind, pointsBefore, pointsAfter }) => ({ kind, pointsBefore, pointsAfter }),
      );

    it('counts and logs an estimate change that the completion waits for', async () => {
      const { sprintId } = await anActiveSprint(project, {
        storyPoints: 5,
        status: IssueStatuses.Done,
      });
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

      const change = raiseEstimate();
      await hold.reached;
      const errors = await settle(change, complete(project, sprintId, 'backlog'));
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors).toEqual([null, null]);
      expect((await sprintRow(sprintId)).completedPoints).toBe(8);
      expect(await estimateLog(sprintId)).toEqual([
        { kind: 'estimate_changed', pointsBefore: 5, pointsAfter: 8 },
      ]);
    });

    it('neither counts nor logs an estimate change that waits for the completion', async () => {
      const { sprintId, ids } = await anActiveSprint(project, {
        storyPoints: 5,
        status: IssueStatuses.Done,
      });
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

      const completion = complete(project, sprintId, 'backlog');
      await hold.reached;
      const errors = await settle(completion, raiseEstimate());
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors).toEqual([null, null]);
      expect((await sprintRow(sprintId)).completedPoints).toBe(5);
      expect(await estimateLog(sprintId)).toEqual([]);
      expect((await issueRow(ids[0]!)).storyPoints).toBe(8);
    });

    describe('while a blocked card moves to done', () => {
      // Monday, the middle of the sprint: the Pulse depends on what is left.
      const at = new Date('2027-01-11T09:00:00Z');
      const onMonday = <T>(work: () => T) => app.get(ServerClock).runAt(at, work);

      /** `TKT-1` of 5 SP in `done` and the blocked `TKT-2` of 3 SP in `review`. */
      const aBlockedSprint = async () => {
        const sprint = await anActiveSprint(
          project,
          { storyPoints: 5, status: IssueStatuses.Done },
          { storyPoints: 3, status: IssueStatuses.Review },
        );
        await app.get(BlockIssueUseCase).execute({
          ...project,
          projectKey: 'TKT',
          actorUserId,
          ref: 'TKT-2',
          reason: 'No access',
          blockingIssueId: null,
        });
        return sprint;
      };

      const moveBlockedToDone = () =>
        app.get(MoveIssueOnBoardUseCase).execute({
          ...project,
          projectKey: 'TKT',
          actorUserId,
          ref: 'TKT-2',
          status: IssueStatuses.Done,
        });

      const resultOf = async (sprintId: string) => {
        const { completedPoints, finalPulseScore } = await sprintRow(sprintId);
        return { completedPoints, finalPulseScore };
      };

      it('counts the card in the points and in the Pulse when the move is first', async () => {
        const { sprintId } = await aBlockedSprint();
        const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

        const move = onMonday(moveBlockedToDone);
        await hold.reached;
        const errors = await settle(
          move,
          onMonday(() => complete(project, sprintId, 'backlog')),
        );
        hold.restore();

        expect(hold.blockedOther).toBe(true);
        expect(errors).toEqual([null, null]);
        expect(await resultOf(sprintId)).toEqual({ completedPoints: 8, finalPulseScore: 100 });
      });

      it('counts the card in neither when the completion is first', async () => {
        const { sprintId } = await aBlockedSprint();
        const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

        const completion = onMonday(() => complete(project, sprintId, 'backlog'));
        await hold.reached;
        const errors = await settle(completion, onMonday(moveBlockedToDone));
        hold.restore();

        expect(hold.blockedOther).toBe(true);
        expect(errors[0]).toBeNull();
        expect(errors[1]).toBeInstanceOf(IssueNotOnBoardError);
        expect(await resultOf(sprintId)).toEqual({ completedPoints: 5, finalPulseScore: 76 });
      });
    });

    const assignedSprint = async () => {
      const boris = await aMember(project, 'member');
      const sprint = await anActiveSprint(project, { storyPoints: 3, assigneeId: boris.userId });
      const remove = () =>
        app.get(RemoveProjectMemberUseCase).execute({
          organizationId: project.organizationId,
          actorMembershipId,
          actorUserId,
          key: 'TKT',
          membershipId: boris.membershipId,
        });
      return { ...sprint, remove };
    };

    const expectCarriedWithoutAssignee = async (sprintId: string, issueId: string) => {
      const next = await prisma.sprint.findFirstOrThrow({
        where: { ...project, status: 'planned' },
      });
      expect(next.id).not.toBe(sprintId);
      expect(await issueRow(issueId)).toMatchObject({ sprintId: next.id, assigneeId: null });
    };

    it('lets a removal of a member wait for a completion that creates a sprint', async () => {
      const { sprintId, ids, remove } = await assignedSprint();
      // The completion holds the issue rows here and has not yet created the new sprint.
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

      const completion = complete(project, sprintId, 'next_sprint');
      await hold.reached;
      const errors = await settle(completion, remove());
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors).toEqual([null, null]);
      await expectCarriedWithoutAssignee(sprintId, ids[0]!);
    });

    it('lets a completion wait for a removal of a member', async () => {
      const { sprintId, ids, remove } = await assignedSprint();
      const hold = holdUntilBlocking(prisma, app.get(ProjectRepository), 'findByKeyForUpdate');

      const removal = remove();
      await hold.reached;
      const errors = await settle(removal, complete(project, sprintId, 'next_sprint'));
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expect(errors).toEqual([null, null]);
      await expectCarriedWithoutAssignee(sprintId, ids[0]!);
    });

    /** Two issues of the sprint: `TKT-1` ranks above `TKT-2`, so the completion locks it first. */
    const blockingPair = async () => {
      const sprint = await anActiveSprint(project, { storyPoints: 3 }, { storyPoints: 5 });
      const block = () =>
        app.get(BlockIssueUseCase).execute({
          ...project,
          projectKey: 'TKT',
          actorUserId,
          ref: 'TKT-1',
          reason: 'Waiting',
          blockingIssueId: sprint.ids[1]!,
        });
      return { ...sprint, block };
    };

    const expectBlockedAndCompleted = async (sprintId: string, ids: string[]) => {
      expect(await issueRow(ids[0]!)).toMatchObject({
        isBlocked: true,
        blockedByIssueId: ids[1],
      });
      expect((await sprintRow(sprintId)).status).toBe('completed');
    };

    it('lets a completion wait for a block of an issue by a lower ranked one', async () => {
      const { sprintId, ids, block } = await blockingPair();
      // The block holds only the blocking issue here and has not yet asked for the blocked one.
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findBlockingIssueForShare');

      const blocking = block();
      await hold.reached;
      const errors = await settle(blocking, complete(project, sprintId, 'backlog'));
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expectNoDeadlock(errors);
      expect(errors).toEqual([null, null]);
      await expectBlockedAndCompleted(sprintId, ids);
    });

    it('lets a block of an issue by another one wait for a completion', async () => {
      const { sprintId, ids, block } = await blockingPair();
      const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

      const completion = complete(project, sprintId, 'backlog');
      await hold.reached;
      const errors = await settle(completion, block());
      hold.restore();

      expect(hold.blockedOther).toBe(true);
      expectNoDeadlock(errors);
      expect(errors).toEqual([null, null]);
      await expectBlockedAndCompleted(sprintId, ids);
    });
  });
});
