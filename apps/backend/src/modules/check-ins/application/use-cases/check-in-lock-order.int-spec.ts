import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../../test/create-test-app.js';
import { holdUntilBlocking, settle } from '../../../../../test/lock-order.js';
import { PrismaService } from '../../../../prisma/prisma.service.js';
import { newId } from '../../../../shared/domain/id.js';
import { IssueRepository } from '../../../issues/application/ports/issue.repository.js';
import { anIssueRow } from '../../../issues/testing/issue-row.js';
import { RemoveProjectMemberUseCase } from '../../../projects/application/use-cases/remove-project-member.use-case.js';
import { CompleteSprintUseCase } from '../../../sprints/application/use-cases/complete-sprint.use-case.js';
import { PlanSprintUseCase } from '../../../sprints/application/use-cases/plan-sprint.use-case.js';
import { StartSprintUseCase } from '../../../sprints/application/use-cases/start-sprint.use-case.js';
import { CheckInSprintNotActiveError } from '../../domain/check-ins.errors.js';
import { SendCheckInUseCase } from './send-check-in.use-case.js';

describe('lock order of a check-in with issues', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  let project: { organizationId: string; projectId: string };
  let anna: Awaited<ReturnType<typeof aMember>>;
  let boris: Awaited<ReturnType<typeof aMember>>;
  let sprintId: string;
  let first: string;
  let second: string;

  const aMember = async (projectRole: 'lead' | 'member') => {
    const userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: projectRole,
        email: `${projectRole}-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    const membershipId = newId();
    await prisma.membership.create({
      data: {
        id: membershipId,
        organizationId: project.organizationId,
        userId,
        role: projectRole === 'lead' ? 'owner' : 'member',
        joinedAt: new Date('2026-12-01T00:00:00Z'),
      },
    });
    await prisma.projectMember.create({
      data: { id: newId(), ...project, membershipId, role: projectRole },
    });
    return { userId, membershipId };
  };

  /** An active sprint with `TKT-1` and `TKT-2`. Anna is the Lead, Boris a Member. */
  beforeEach(async () => {
    const organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        // Every day is a working day: the check-in is sent at the real time.
        workingDays: 127,
      },
    });
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
    await prisma.issueCounter.create({ data: { projectId, organizationId, lastNumber: 9 } });
    project = { organizationId, projectId };
    anna = await aMember('lead');
    boris = await aMember('member');

    const period = { startDate: '2027-01-04', endDate: '2027-01-17' };
    const sprint = await app
      .get(PlanSprintUseCase)
      .execute({ ...project, name: 'Sprint 1', ...period });
    sprintId = sprint.id;
    first = await anIssueRow(prisma, project, 1, { sprintId, storyPoints: 3 });
    second = await anIssueRow(prisma, project, 2, { sprintId, storyPoints: 5 });
    await app.get(StartSprintUseCase).execute({ ...project, sprintId, goal: 'Ship it', ...period });
  });

  const send = (author: { userId: string; membershipId: string }, ...linkedIssueIds: string[]) =>
    app.get(SendCheckInUseCase).execute({
      ...project,
      projectKey: 'TKT',
      membershipId: author.membershipId,
      userId: author.userId,
      sprintId,
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: 'Жду доступ',
      confidence: 4,
      linkedIssueIds,
    });

  const issueRow = (id: string) => prisma.issue.findUniqueOrThrow({ where: { id } });
  const blocksOf = (issueId: string) =>
    prisma.activityEvent.count({ where: { issueId, type: 'issue_blocked' } });

  it('refuses a check-in that waited for the completion of the sprint and blocks nothing', async () => {
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'listSprintIssues');

    const completion = app.get(CompleteSprintUseCase).execute({
      ...project,
      projectKey: 'TKT',
      membershipId: anna.membershipId,
      sprintLengthDays: 14,
      sprintId,
      openIssuesTo: 'backlog',
    });
    await hold.reached;
    const errors = await settle(completion, send(boris, first));
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(errors[0]).toBeNull();
    expect(errors[1]).toBeInstanceOf(CheckInSprintNotActiveError);
    expect(await prisma.checkIn.count({ where: { sprintId } })).toBe(0);
    expect(await issueRow(first)).toMatchObject({ isBlocked: false });
  });

  const aRemovalOfTheAssignee = async () => {
    const vera = await aMember('member');
    await prisma.issue.update({ where: { id: first }, data: { assigneeId: vera.userId } });
    return () =>
      app.get(RemoveProjectMemberUseCase).execute({
        organizationId: project.organizationId,
        actorMembershipId: anna.membershipId,
        actorUserId: anna.userId,
        key: 'TKT',
        membershipId: vera.membershipId,
      });
  };

  const expectBlockedWithoutAssignee = async () => {
    expect(await issueRow(first)).toMatchObject({ isBlocked: true, assigneeId: null });
    expect(await prisma.checkIn.count({ where: { sprintId } })).toBe(1);
  };

  it('lets a removal of the assignee wait for a check-in', async () => {
    const remove = await aRemovalOfTheAssignee();
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

    const checkIn = send(boris, first);
    await hold.reached;
    const errors = await settle(checkIn, remove());
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(errors).toEqual([null, null]);
    await expectBlockedWithoutAssignee();
  });

  it('lets a check-in wait for a removal of the assignee', async () => {
    const remove = await aRemovalOfTheAssignee();
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'releaseAssignees');

    const removal = remove();
    await hold.reached;
    const errors = await settle(removal, send(boris, first));
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(errors).toEqual([null, null]);
    await expectBlockedWithoutAssignee();
  });

  it('runs two check-ins with the same issues one after another and blocks each issue once', async () => {
    const hold = holdUntilBlocking(prisma, app.get(IssueRepository), 'findByRefForUpdate');

    const ofBoris = send(boris, first, second);
    await hold.reached;
    const errors = await settle(ofBoris, send(anna, second, first));
    hold.restore();

    expect(hold.blockedOther).toBe(true);
    expect(errors).toEqual([null, null]);
    expect(await prisma.checkIn.count({ where: { sprintId } })).toBe(2);
    expect(await blocksOf(first)).toBe(1);
    expect(await blocksOf(second)).toBe(1);
  });
});
