import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintGoal } from '../domain/sprint-goal.js';
import { SprintPeriod } from '../domain/sprint-period.js';
import { SprintPulseReading, SprintPulseZones } from '../domain/sprint-pulse-reading.js';
import { ActiveSprintExistsError } from '../domain/sprints.errors.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';
import { anIssueRow } from '../../issues/testing/issue-row.js';
import { aSprint } from '../testing/sprint.factory.js';
import { PrismaSprintNumberSequence } from './prisma-sprint-number-sequence.js';
import { PrismaSprintRepository } from './prisma-sprint.repository.js';

describe('PrismaSprintRepository and PrismaSprintNumberSequence', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sprints: PrismaSprintRepository;
  let sequence: PrismaSprintNumberSequence;
  let unitOfWork: PrismaUnitOfWork;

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
      data: { id: projectId, organizationId, name: 'Tkt', key: 'TKT', defaultSprintDays: 14 },
    });
    return { organizationId, projectId };
  };

  const store = async (
    project: { organizationId: string; projectId: string },
    options: Parameters<typeof aSprint>[0],
  ) => {
    const sprint = aSprint({ id: newId(), ...project, ...options });
    await sprints.add(sprint);
    return sprint;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    sprints = new PrismaSprintRepository(prisma);
    sequence = new PrismaSprintNumberSequence(prisma);
    unitOfWork = new PrismaUnitOfWork(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves a sprint and reads it back with the same days', async () => {
    const project = await aProject();
    const sprint = await store(project, {
      number: 1,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    });

    const [found] = await sprints.listOpen(project.projectId);

    expect(found?.id).toBe(sprint.id);
    expect(found?.number).toBe(1);
    expect(found?.name.value).toBe('Спринт 1');
    expect(found?.status).toBe('planned');
    expect(found?.period.start.toString()).toBe('2027-01-04');
    expect(found?.period.end.toString()).toBe('2027-01-17');
    const row = await prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
    expect(row.startedAt).toBeNull();
    expect(row.goal).toBeNull();
  });

  it('hands out numbers 1 and 2 one after another', async () => {
    const project = await aProject();

    const first = await unitOfWork.run(() =>
      sequence.next(project.organizationId, project.projectId),
    );
    const second = await unitOfWork.run(() =>
      sequence.next(project.organizationId, project.projectId),
    );

    expect([first, second]).toEqual([1, 2]);
  });

  it('hands out different numbers to two concurrent transactions', async () => {
    const project = await aProject();

    const numbers = await Promise.all([
      unitOfWork.run(() => sequence.next(project.organizationId, project.projectId)),
      unitOfWork.run(() => sequence.next(project.organizationId, project.projectId)),
    ]);

    expect(numbers.toSorted()).toEqual([1, 2]);
  });

  it('peeks the next number without moving the counter', async () => {
    const project = await aProject();
    expect(await sequence.peek(project.projectId)).toBe(1);

    await unitOfWork.run(() => sequence.next(project.organizationId, project.projectId));

    expect(await sequence.peek(project.projectId)).toBe(2);
    expect(await sequence.peek(project.projectId)).toBe(2);
  });

  it('finds the latest end date, not the end of the last created sprint', async () => {
    const project = await aProject();
    await store(project, { number: 1, startDate: '2027-02-01', endDate: '2027-02-28' });
    await store(project, { number: 2, startDate: '2027-01-04', endDate: '2027-01-17' });

    const latest = await sprints.latestEndDate(project.projectId);

    expect(latest?.equals(CalendarDate.parse('2027-02-28'))).toBe(true);
  });

  it('returns null as the latest end date when the project has no sprints', async () => {
    const project = await aProject();
    expect(await sprints.latestEndDate(project.projectId)).toBeNull();
  });

  it('lists the open sprints of the project, the active one first and then the planned ones by start date and number', async () => {
    const project = await aProject();
    const other = await aProject();
    await store(project, { number: 1, startDate: '2027-02-01', endDate: '2027-02-14' });
    await store(project, { number: 2, startDate: '2027-01-04', endDate: '2027-01-17' });
    await store(project, { number: 3, startDate: '2027-01-04', endDate: '2027-01-10' });
    await store(other, { number: 1, startDate: '2027-01-01', endDate: '2027-01-02' });

    const listed = await sprints.listOpen(project.projectId);

    expect(listed.map((sprint) => sprint.number)).toEqual([2, 3, 1]);
  });

  const complete = async (
    project: { organizationId: string; projectId: string },
    number: number,
    completedPoints: number | null,
    completedAt: string,
  ) => {
    const sprint = await store(project, { number });
    await prisma.sprint.update({
      where: { id: sprint.id },
      data: { status: 'completed', completedPoints, completedAt: new Date(completedAt) },
    });
    return sprint;
  };

  describe('listRecentCompleted', () => {
    const recent = async (projectId: string, limit: number) =>
      (await sprints.listRecentCompleted(projectId, limit)).map((sprint) => [
        sprint.number,
        sprint.completedPoints,
      ]);

    it('returns at most the limit of completed sprints, the latest completed first', async () => {
      const project = await aProject();
      await complete(project, 1, 10, '2027-01-17T12:00:00Z');
      await complete(project, 2, 20, '2027-01-31T12:00:00Z');
      await complete(project, 3, 21, '2027-02-14T12:00:00Z');
      await complete(project, 4, 22, '2027-02-28T12:00:00Z');

      expect(await recent(project.projectId, 3)).toEqual([
        [4, 22],
        [3, 21],
        [2, 20],
      ]);
    });

    it('orders by completion time, not by sprint number', async () => {
      const project = await aProject();
      await complete(project, 1, 5, '2027-03-01T12:00:00Z');
      await complete(project, 2, 7, '2027-02-01T12:00:00Z');

      expect(await recent(project.projectId, 1)).toEqual([[1, 5]]);
    });

    it('takes the higher number as the later one when the completion times are equal', async () => {
      const project = await aProject();
      await complete(project, 1, 5, '2027-02-01T12:00:00Z');
      await complete(project, 2, 7, '2027-02-01T12:00:00Z');

      expect(await recent(project.projectId, 1)).toEqual([[2, 7]]);
    });

    it('keeps null completed points of a completed sprint', async () => {
      const project = await aProject();
      await complete(project, 1, 30, '2027-01-17T12:00:00Z');
      await complete(project, 2, null, '2027-01-31T12:00:00Z');

      expect(await recent(project.projectId, 3)).toEqual([
        [2, null],
        [1, 30],
      ]);
    });

    it('skips planned sprints and sprints of other projects', async () => {
      const project = await aProject();
      const other = await aProject();
      await store(project, { number: 1 });
      await complete(other, 1, 40, '2027-01-17T12:00:00Z');

      expect(await recent(project.projectId, 3)).toEqual([]);
    });
  });

  describe('listActive', () => {
    it('returns only the active sprints of the listed projects', async () => {
      const [tkt, web, other] = [await aProject(), await aProject(), await aProject()];
      await store(tkt, { number: 1, status: SprintStatuses.Completed });
      const tktActive = await store(tkt, { number: 2, status: SprintStatuses.Active });
      await store(tkt, { number: 3 });
      const webActive = await store(web, { number: 1, status: SprintStatuses.Active });
      await store(other, { number: 1, status: SprintStatuses.Active });

      const listed = await sprints.listActive([tkt.projectId, web.projectId]);

      expect(listed.map((sprint) => sprint.id).toSorted()).toEqual(
        [tktActive.id, webActive.id].toSorted(),
      );
    });

    it('returns no sprints for an empty list of projects', async () => {
      await store(await aProject(), { number: 1, status: SprintStatuses.Active });

      expect(await sprints.listActive([])).toEqual([]);
    });
  });

  describe('listCompleted', () => {
    const numbersOf = async (projectId: string) =>
      (await sprints.listCompleted(projectId)).map((sprint) => sprint.number);

    it('reads a completed sprint with its goal, dates, commitment and completed points', async () => {
      const project = await aProject();
      const sprint = await store(project, {
        number: 1,
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      await prisma.sprint.update({
        where: { id: sprint.id },
        data: {
          status: 'completed',
          goal: 'Запустить онбординг',
          committedPoints: 8,
          completedPoints: 5,
          completedAt: new Date('2027-01-17T12:00:00Z'),
        },
      });

      const [listed, ...rest] = await sprints.listCompleted(project.projectId);

      expect(rest).toEqual([]);
      expect(listed?.id).toBe(sprint.id);
      expect(listed?.name.value).toBe('Спринт 1');
      expect(listed?.status).toBe('completed');
      expect(listed?.goal?.value).toBe('Запустить онбординг');
      expect(listed?.period.start.toString()).toBe('2027-01-04');
      expect(listed?.period.end.toString()).toBe('2027-01-17');
      expect(listed?.committedPoints).toBe(8);
      expect(listed?.completedPoints).toBe(5);
    });

    it('leaves out the active and the planned sprints', async () => {
      const project = await aProject();
      await complete(project, 1, 5, '2027-01-17T12:00:00Z');
      const active = await store(project, { number: 2 });
      await prisma.sprint.update({ where: { id: active.id }, data: { status: 'active' } });
      await store(project, { number: 3 });

      expect(await numbersOf(project.projectId)).toEqual([1]);
    });

    it('is empty when the project has only a planned sprint', async () => {
      const project = await aProject();
      await store(project, { number: 1 });

      expect(await sprints.listCompleted(project.projectId)).toEqual([]);
    });

    it('orders by completion time, not by sprint number', async () => {
      const project = await aProject();
      await complete(project, 2, 7, '2027-02-01T12:00:00Z');
      await complete(project, 1, 5, '2027-03-01T12:00:00Z');

      expect(await numbersOf(project.projectId)).toEqual([1, 2]);
    });

    it('puts the higher number first when two sprints were completed at the same time', async () => {
      const project = await aProject();
      await complete(project, 1, 5, '2027-02-01T12:00:00Z');
      await complete(project, 2, 7, '2027-02-01T12:00:00Z');

      expect(await numbersOf(project.projectId)).toEqual([2, 1]);
    });

    it('leaves out completed sprints of another project', async () => {
      const project = await aProject();
      const other = await aProject();
      const own = await complete(project, 1, 5, '2027-01-17T12:00:00Z');
      await complete(other, 1, 40, '2027-01-18T12:00:00Z');

      const listed = await sprints.listCompleted(project.projectId);

      expect(listed.map((sprint) => sprint.id)).toEqual([own.id]);
    });
  });

  it('finds a sprint of the project by id', async () => {
    const project = await aProject();
    const sprint = await store(project, { number: 1 });

    const found = await sprints.findInProject(project.projectId, sprint.id);

    expect(found?.id).toBe(sprint.id);
    expect(found?.number).toBe(1);
  });

  it('does not find a sprint through another project, even of the same organization', async () => {
    const project = await aProject();
    const other = await aProject();
    const sprint = await store(other, { number: 1 });

    expect(await sprints.findInProject(project.projectId, sprint.id)).toBeNull();
  });

  it('does not find a sprint of another organization', async () => {
    const acme = await aProject();
    const beta = await aProject();
    const sprint = await store(beta, { number: 1 });

    expect(await sprints.findInProject(acme.projectId, sprint.id)).toBeNull();
  });

  it('returns null for an identifier that is not a UUID', async () => {
    const project = await aProject();
    expect(await sprints.findInProject(project.projectId, 'not-a-uuid')).toBeNull();
  });

  describe('open sprints', () => {
    it('puts the active sprint first and skips completed sprints', async () => {
      const project = await aProject();
      await store(project, { number: 1, startDate: '2027-02-01', endDate: '2027-02-14' });
      await store(project, { number: 2, startDate: '2027-01-04', endDate: '2027-01-17' });
      const active = await store(project, {
        number: 3,
        startDate: '2027-03-01',
        endDate: '2027-03-14',
      });
      const done = await store(project, { number: 4 });
      await prisma.sprint.update({ where: { id: active.id }, data: { status: 'active' } });
      await prisma.sprint.update({ where: { id: done.id }, data: { status: 'completed' } });

      const listed = await sprints.listOpen(project.projectId);

      expect(listed.map((sprint) => sprint.number)).toEqual([3, 2, 1]);
    });

    it('reads the goal, the start time and the committed points of an active sprint', async () => {
      const project = await aProject();
      const sprint = await store(project, { number: 1 });
      await prisma.sprint.update({
        where: { id: sprint.id },
        data: {
          status: 'active',
          goal: 'Ship it',
          startedAt: new Date('2027-01-04T09:00:00Z'),
          committedPoints: 8,
        },
      });

      const [found] = await sprints.listOpen(project.projectId);

      expect(found?.goal?.value).toBe('Ship it');
      expect(found?.startedAt).toEqual(new Date('2027-01-04T09:00:00Z'));
      expect(found?.committedPoints).toBe(8);
    });
  });

  describe('hasActive', () => {
    it('is true only when the project has an active sprint', async () => {
      const project = await aProject();
      const other = await aProject();
      const sprint = await store(project, { number: 1 });
      expect(await sprints.hasActive(project.projectId)).toBe(false);

      await prisma.sprint.update({ where: { id: sprint.id }, data: { status: 'active' } });

      expect(await sprints.hasActive(project.projectId)).toBe(true);
      expect(await sprints.hasActive(other.projectId)).toBe(false);
    });
  });

  describe('findInProjectForUpdate', () => {
    it('finds a sprint of the project inside a transaction', async () => {
      const project = await aProject();
      const sprint = await store(project, { number: 1 });

      const found = await unitOfWork.run(() =>
        sprints.findInProjectForUpdate(project.projectId, sprint.id),
      );

      expect(found?.id).toBe(sprint.id);
    });

    it('returns null for a sprint of another project and for a malformed id', async () => {
      const project = await aProject();
      const other = await aProject();
      const sprint = await store(other, { number: 1 });

      await unitOfWork.run(async () => {
        expect(await sprints.findInProjectForUpdate(project.projectId, sprint.id)).toBeNull();
        expect(await sprints.findInProjectForUpdate(project.projectId, 'not-a-uuid')).toBeNull();
      });
    });
  });

  describe('saveStart', () => {
    const startWith = async (
      project: { organizationId: string; projectId: string },
      sprint: Awaited<ReturnType<typeof store>>,
      issues: { issueId: string; storyPoints: number | null }[],
      at: Date,
    ) => {
      const commitment = sprint.start({
        goal: SprintGoal.create('  Ship it  '),
        period: new SprintPeriod(
          CalendarDate.parse('2027-02-01'),
          CalendarDate.parse('2027-02-14'),
        ),
        issues,
        projectHasActiveSprint: false,
        at,
      });
      await unitOfWork.run(() => sprints.saveStart(sprint, commitment));
      return project;
    };

    it('stores the status, goal, dates, start time, committed points and the scope records', async () => {
      const project = await aProject();
      const sprint = await store(project, { number: 1 });
      const first = await anIssueRow(prisma, project, 1);
      const second = await anIssueRow(prisma, project, 2);
      const at = new Date('2027-01-05T10:00:00Z');

      await startWith(
        project,
        sprint,
        [
          { issueId: first, storyPoints: 5 },
          { issueId: second, storyPoints: null },
        ],
        at,
      );

      const row = await prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
      expect(row.status).toBe('active');
      expect(row.goal).toBe('Ship it');
      expect(row.startDate.toISOString().slice(0, 10)).toBe('2027-02-01');
      expect(row.endDate.toISOString().slice(0, 10)).toBe('2027-02-14');
      expect(row.startedAt).toEqual(at);
      expect(row.committedPoints).toBe(5);
      const scope = await prisma.sprintIssue.findMany({
        where: { sprintId: sprint.id },
        orderBy: { issueId: 'asc' },
      });
      expect(scope).toHaveLength(2);
      const byIssue = new Map(scope.map((entry) => [entry.issueId, entry]));
      expect(byIssue.get(first)).toMatchObject({
        committed: true,
        pointsAtAdd: 5,
        addedAt: at,
        removedAt: null,
        outcome: null,
        organizationId: project.organizationId,
      });
      expect(byIssue.get(second)).toMatchObject({
        committed: true,
        pointsAtAdd: null,
        addedAt: at,
      });
    });

    it('translates the database refusal of a second active sprint into ActiveSprintExistsError', async () => {
      const project = await aProject();
      const running = await store(project, { number: 1 });
      await prisma.sprint.update({ where: { id: running.id }, data: { status: 'active' } });
      const next = await store(project, { number: 2 });
      const issueId = await anIssueRow(prisma, project, 1);

      await expect(
        startWith(project, next, [{ issueId, storyPoints: 3 }], new Date('2027-01-05T10:00:00Z')),
      ).rejects.toBeInstanceOf(ActiveSprintExistsError);

      const row = await prisma.sprint.findUniqueOrThrow({ where: { id: next.id } });
      expect(row.status).toBe('planned');
    });
  });

  describe('concurrent saveStart', () => {
    it('lets one of two concurrent starts of different sprints win and refuses the other', async () => {
      const project = await aProject();
      const first = await store(project, { number: 1 });
      const second = await store(project, { number: 2 });
      const at = new Date('2027-01-05T10:00:00Z');
      const run = (sprint: typeof first, issueId: string) => {
        const commitment = sprint.start({
          goal: SprintGoal.create('Goal'),
          period: sprint.period,
          issues: [{ issueId, storyPoints: 1 }],
          projectHasActiveSprint: false,
          at,
        });
        return unitOfWork.run(() => sprints.saveStart(sprint, commitment));
      };
      const firstIssue = await anIssueRow(prisma, project, 1);
      const secondIssue = await anIssueRow(prisma, project, 2);

      const results = await Promise.allSettled([run(first, firstIssue), run(second, secondIssue)]);

      const failed = results.filter((result) => result.status === 'rejected');
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(failed[0]?.reason).toBeInstanceOf(ActiveSprintExistsError);
      expect(await prisma.sprint.count({ where: { ...project, status: 'active' } })).toBe(1);
    });
  });

  describe('final Pulse', () => {
    const aCompletedRow = async () => {
      const project = await aProject();
      const sprint = await store(project, { number: 1, status: SprintStatuses.Completed });
      const write = (data: { finalPulseScore?: number; finalPulseZone?: 'steady' | 'skip' }) =>
        prisma.sprint.update({ where: { id: sprint.id }, data });
      const read = () => sprints.findInProject(project.projectId, sprint.id);
      return { write, read };
    };

    it('reads the score and the zone of a sprint', async () => {
      const row = await aCompletedRow();
      await row.write({ finalPulseScore: 76, finalPulseZone: 'skip' });

      expect((await row.read())?.finalPulse).toMatchObject({ score: 76, zone: 'skip' });
    });

    it('reads no final Pulse of a sprint without one', async () => {
      const row = await aCompletedRow();

      expect((await row.read())?.finalPulse).toBeNull();
    });

    it.each([
      ['a score without a zone', { finalPulseScore: 76 }],
      ['a zone without a score', { finalPulseZone: 'skip' as const }],
      ['a score below 0', { finalPulseScore: -1, finalPulseZone: 'skip' as const }],
      ['a score above 100', { finalPulseScore: 101, finalPulseZone: 'steady' as const }],
    ])('is refused by the database for %s', async (_name, data) => {
      const row = await aCompletedRow();

      await expect(row.write(data)).rejects.toThrow('sprints_final_pulse_check');
      expect((await row.read())?.finalPulse).toBeNull();
    });
  });

  describe('saveCompletion', () => {
    const at = new Date('2027-01-11T10:00:00Z');

    const anActiveSprintWith = async (
      issues: { done: boolean; storyPoints: number | null; removed?: boolean }[],
    ) => {
      const project = await aProject();
      const sprint = await store(project, { number: 1 });
      const scope = [];
      for (const [index, issue] of issues.entries()) {
        const issueId = await anIssueRow(prisma, project, index + 1);
        scope.push({ ...issue, issueId });
      }
      const commitment = sprint.start({
        goal: SprintGoal.create('Ship it'),
        period: sprint.period,
        issues: scope,
        projectHasActiveSprint: false,
        at: new Date('2027-01-04T10:00:00Z'),
      });
      await unitOfWork.run(() => sprints.saveStart(sprint, commitment));
      for (const { issueId } of scope.filter((issue) => issue.removed)) {
        await prisma.sprintIssue.update({
          where: { sprintId_issueId: { sprintId: sprint.id, issueId } },
          data: { removedAt: new Date('2027-01-06T10:00:00Z'), outcome: 'removed' },
        });
      }
      return { project, sprint, issueIds: scope.map((issue) => issue.issueId), scope };
    };

    const completeAndSave = async ({
      sprint,
      scope,
    }: Awaited<ReturnType<typeof anActiveSprintWith>>) => {
      const completion = sprint.complete({
        issues: scope.filter((issue) => !issue.removed),
        pulse: SprintPulseReading.of(76, SprintPulseZones.Skip),
        at,
      });
      await unitOfWork.run(() => sprints.saveCompletion(sprint, completion));
    };

    const recordsOf = async (sprintId: string) => {
      const rows = await prisma.sprintIssue.findMany({ where: { sprintId } });
      return new Map(rows.map((row) => [row.issueId, row]));
    };

    it('stores the status, the completion time and the completed points', async () => {
      const active = await anActiveSprintWith([
        { done: true, storyPoints: 5 },
        { done: false, storyPoints: 3 },
      ]);

      await completeAndSave(active);

      const row = await prisma.sprint.findUniqueOrThrow({ where: { id: active.sprint.id } });
      expect(row.status).toBe('completed');
      expect(row.completedAt).toEqual(at);
      expect(row.completedPoints).toBe(5);
      expect(row.committedPoints).toBe(8);
      expect(row.finalPulseScore).toBe(76);
      expect(row.finalPulseZone).toBe('skip');
      expect(row.goal).toBe('Ship it');
    });

    it('marks the done issue done and the open one carried over, without a removal time and without a log entry', async () => {
      const active = await anActiveSprintWith([
        { done: true, storyPoints: 5 },
        { done: false, storyPoints: 3 },
      ]);
      const [done, open] = active.issueIds;

      await completeAndSave(active);

      const records = await recordsOf(active.sprint.id);
      expect(records.get(done!)).toMatchObject({ outcome: 'done', removedAt: null });
      expect(records.get(open!)).toMatchObject({ outcome: 'carried_over', removedAt: null });
      expect(await prisma.sprintScopeChange.count({ where: { sprintId: active.sprint.id } })).toBe(
        0,
      );
    });

    it('keeps the outcome and the removal time of an issue that was removed before', async () => {
      const active = await anActiveSprintWith([
        { done: true, storyPoints: 5 },
        { done: false, storyPoints: 3, removed: true },
      ]);
      const removed = active.issueIds[1]!;

      await completeAndSave(active);

      expect((await recordsOf(active.sprint.id)).get(removed)).toMatchObject({
        outcome: 'removed',
        removedAt: new Date('2027-01-06T10:00:00Z'),
      });
    });

    it('reads the completed sprint among the recent completed ones', async () => {
      const active = await anActiveSprintWith([{ done: true, storyPoints: 5 }]);

      await completeAndSave(active);

      const recent = await sprints.listRecentCompleted(active.project.projectId, 3);
      expect(recent.map((sprint) => sprint.completedPoints)).toEqual([5]);
    });
  });

  describe('index sprints_one_active_per_project', () => {
    it('refuses a second active sprint of a project written directly', async () => {
      const project = await aProject();
      const first = await store(project, { number: 1 });
      const second = await store(project, { number: 2 });
      await prisma.sprint.update({ where: { id: first.id }, data: { status: 'active' } });

      await expect(
        prisma.sprint.update({ where: { id: second.id }, data: { status: 'active' } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('allows an active sprint in each of two projects', async () => {
      const a = await aProject();
      const b = await aProject();
      const first = await store(a, { number: 1 });
      const second = await store(b, { number: 1 });

      await prisma.sprint.update({ where: { id: first.id }, data: { status: 'active' } });
      await prisma.sprint.update({ where: { id: second.id }, data: { status: 'active' } });

      expect(await sprints.hasActive(b.projectId)).toBe(true);
    });
  });

  it('lists the active sprints of all organizations', async () => {
    const acme = await aProject();
    const beta = await aProject();
    const active = await store(acme, { number: 1, status: SprintStatuses.Active });
    const planned = await store(acme, { number: 2 });
    const completed = await store(beta, { number: 1, status: SprintStatuses.Completed });
    const other = await store(beta, { number: 2, status: SprintStatuses.Active });

    // Other test files share the database, so only the sprints of this test are compared.
    const own = [active, planned, completed, other].map((sprint) => sprint.id);
    const listed = (await sprints.listAllActive()).map((sprint) => sprint.id);

    expect(listed.filter((id) => own.includes(id)).toSorted()).toEqual(
      [active.id, other.id].toSorted(),
    );
  });
});
