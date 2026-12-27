import { Logger, type INestApplication } from '@nestjs/common';
import { sprintPulseResponseSchema } from '@takt/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { PulseRecalculationQueue } from '../application/ports/pulse-recalculation-queue.js';
import { RecalculateSprintPulseUseCase } from '../application/use-cases/recalculate-sprint-pulse.use-case.js';
import type { RecordingPulseRecalculationQueue } from '../testing/recording-pulse-recalculation-queue.js';

// 2027-01-04 is the Monday on which the sprint starts and 2027-01-11 is the next Monday. "Acme"
// lives in Europe/Moscow (UTC+3).
const START = '2027-01-04T07:00:00Z';
const FRIDAY = '2027-01-08T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const PERIOD = { startDate: '2027-01-04', endDate: '2027-01-17' };

const flowOf = (reasons: unknown) =>
  (reasons as { kind: string }[]).find(({ kind }) => kind === 'flow');

describe('background recalculation of the Pulse (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let queue: RecordingPulseRecalculationQueue;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
    queue = app.get(PulseRecalculationQueue) as RecordingPulseRecalculationQueue;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Sprint 1" of `TKT`, in which Anna and Boris may check in. `TKT-1` of 5 SP is done and
   * `TKT-2` of 5 SP is in progress with Boris, so on the second Monday the Pulse is 100. Anna has
   * read it, so it is saved, and the queue has no jobs of the sprint.
   */
  const aSprint = async () => {
    const [anna, boris] = await Promise.all(['Анна', 'Борис'].map((name) => kit.signUp({ name })));
    const org = await kit.createOrganization(anna!.cookie);
    await kit.addMember(org.id, boris!.email, 'member');
    const project = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna!.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    const membershipId = await kit.membershipIdOf(org.id, boris!.email);
    await kit
      .send('post', `${project}/members`, anna!.cookie)
      .send({ membershipId, role: 'member', scrumRole: 'developer' })
      .expect(201);
    const sprint = await kit
      .send('post', `${project}/sprints`, anna!.cookie)
      .send({ name: 'Спринт 1', ...PERIOD })
      .expect(201);
    const sprintId = sprint.body.id as string;

    const createIssue = async () => {
      const res = await kit
        .send('post', `${project}/issues`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ type: 'task', title: 'Задача', storyPoints: 5 })
        .expect(201);
      const issue = res.body as { id: string; key: string };
      await kit
        .send('put', `${project}/issues/${issue.id}/backlog-position`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      return issue;
    };
    const done = await createIssue();
    const open = await createIssue();
    await kit
      .send('post', `${project}/sprints/${sprintId}/start`, anna!.cookie)
      .set('X-Takt-Now', START)
      .send({ goal: 'Цель', ...PERIOD })
      .expect(200);
    const user = await kit.prisma.user.findUniqueOrThrow({ where: { email: boris!.email } });
    const change = (ref: string, changes: object) =>
      kit
        .send('patch', `${project}/issues/${ref}`, anna!.cookie)
        .set('X-Takt-Now', FRIDAY)
        .send(changes)
        .expect(200);
    await change(done.key, { status: 'done' });
    await change(open.key, { status: 'in_progress', assigneeId: user.id });

    const read = async (at = MONDAY) => {
      const res = await kit
        .send('get', `${project}/sprints/${sprintId}/pulse`, anna!.cookie)
        .set('X-Takt-Now', at)
        .expect(200);
      return sprintPulseResponseSchema.parse(res.body);
    };
    expect((await read()).score).toBe(100);
    queue.take(sprintId);

    const block = (at = MONDAY) =>
      kit
        .send('put', `${project}/issues/${open.key}/blocker`, boris!.cookie)
        .set('X-Takt-Now', at)
        .send({ reason: 'Жду доступ', blockingIssueId: null })
        .expect(200);

    return { anna: anna!, boris: boris!, project, sprintId, open, read, block };
  };

  /** Runs the waiting jobs of the sprint, as the worker does. @returns them */
  const runJobs = async (sprintId: string) => {
    const jobs = queue.take(sprintId);
    for (const job of jobs) await app.get(RecalculateSprintPulseUseCase).execute(job);
    return jobs;
  };

  const savedPulse = (sprintId: string) =>
    kit.prisma.sprintPulse.findUniqueOrThrow({ where: { sprintId } });

  it('saves the Pulse of a blocked issue without a read of any page', async () => {
    const s = await aSprint();

    await s.block();
    await runJobs(s.sprintId);

    const saved = await savedPulse(s.sprintId);
    expect(saved.score).toBe(76);
    expect(JSON.stringify(flowOf(saved.reasons))).toContain(s.open.id);
    // The calculation is newer than the change, so the next read takes it as it is.
    expect(saved.measuredNo! > saved.changedNo).toBe(true);
  });

  it('queues one job for a check-in that blocks an issue, and it counts both', async () => {
    const s = await aSprint();

    await kit
      .send('post', `${s.project}/sprints/${s.sprintId}/check-ins`, s.boris.cookie)
      .set('X-Takt-Now', MONDAY)
      .send({
        doneText: 'Сделал',
        planText: 'Сделаю',
        blockersText: 'Жду доступ',
        confidence: 1,
        linkedIssueIds: [s.open.id],
      })
      .expect(201);
    const jobs = await runJobs(s.sprintId);

    expect(jobs).toHaveLength(1);
    expect((await savedPulse(s.sprintId)).score).toBe(67);
  });

  it('queues the job with the day of the request', async () => {
    const s = await aSprint();

    await s.block();

    expect(queue.take(s.sprintId).map(({ day }) => day.toString())).toEqual(['2027-01-11']);
  });

  it('answers the next day with a Pulse of that day after a change just before midnight', async () => {
    const s = await aSprint();

    // 23:59:50 in Moscow.
    await s.block('2027-01-11T20:59:50Z');
    // The job runs by the real time, far from the day of the request.
    await runJobs(s.sprintId);
    expect((await savedPulse(s.sprintId)).day).toEqual(new Date('2027-01-11'));

    const pulse = await s.read('2027-01-12T07:00:00Z');

    expect(pulse.cardiogram.today).toBe('2027-01-12');
    expect((await savedPulse(s.sprintId)).day).toEqual(new Date('2027-01-12'));
    expect(pulse.reasons).toContainEqual(
      expect.objectContaining({
        kind: 'flow',
        issues: [expect.objectContaining({ id: s.open.id, state: 'blocked' })],
      }),
    );
  });

  it('keeps the final Pulse of a sprint that is completed before its job runs', async () => {
    const s = await aSprint();
    await s.block();
    await kit
      .send('post', `${s.project}/sprints/${s.sprintId}/complete`, s.anna.cookie)
      .set('X-Takt-Now', '2027-01-11T07:00:10Z')
      .send({ openIssuesTo: 'backlog' })
      .expect(200);
    const before = await savedPulse(s.sprintId);

    const jobs = await runJobs(s.sprintId);

    expect(jobs.length).toBeGreaterThan(0);
    expect(await savedPulse(s.sprintId)).toEqual(before);
    const finalPulse = { score: 76, zone: 'skip' };
    const overview = await kit.send('get', `${s.project}/sprints/1`, s.anna.cookie).expect(200);
    expect(overview.body.finalPulse).toEqual(finalPulse);
    const history = await kit.send('get', `${s.project}/sprints`, s.anna.cookie).expect(200);
    expect(history.body.sprints).toMatchObject([{ finalPulse }]);
  });

  it('keeps a block and answers 200 when the queue refuses its job', async () => {
    const s = await aSprint();
    vi.spyOn(queue, 'enqueue').mockRejectedValue(new Error('The queue is down'));
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    const res = await s.block();

    expect(res.body.blocker).toMatchObject({ reason: 'Жду доступ' });
    expect(errorLog.mock.calls.map(([message]) => String(message))).toEqual([
      expect.stringContaining(s.sprintId),
    ]);
    expect((await s.read()).score).toBe(76);
  });
});
