import { type INestApplication, Logger } from '@nestjs/common';
import { sprintPulseResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { ServerClock } from '../../../clock/server-clock.js';
import { JobScheduler } from '../../../jobs/job-scheduler.js';
import type { ManualJobScheduler } from '../../../jobs/testing/manual-job-scheduler.js';
import { PulseCheckIns } from '../application/ports/pulse-check-ins.js';
import { PulseSprints } from '../application/ports/pulse-sprints.js';

/*
 * The job takes all active sprints of the database that the test files share, whatever their
 * dates. A run would save a new Pulse for a sprint of another file in the middle of its test, and
 * it could also write a notification there. So the runs of this file take only its own sprints.
 */
// 2038-01-04 is the Monday on which the sprint starts and 2038-01-11 is the next Monday. "Acme"
// lives in Europe/Moscow (UTC+3).
const START = '2038-01-04T07:00:00Z';
const MONDAY_1800 = '2038-01-11T15:00:00Z';
const PERIOD = { startDate: '2038-01-04', endDate: '2038-01-17' };

describe('the job pulse-snapshots (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let scheduler: ManualJobScheduler;
  /** The sprints that the runs of the job may take. */
  const ownSprints = new Set<string>();

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
    scheduler = app.get(JobScheduler) as ManualJobScheduler;
    // Stays for the whole file, so no test may restore all mocks.
    const sprints = app.get(PulseSprints, { strict: false });
    const listActive = sprints.listActive.bind(sprints);
    vi.spyOn(sprints, 'listActive').mockImplementation(async () =>
      (await listActive()).filter(({ id }) => ownSprints.has(id)),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const runAt = (moment: string) =>
    app.get(ServerClock).runAt(new Date(moment), () => scheduler.run('pulse-snapshots'));

  const snapshotsOf = async (sprintId: string) => {
    const rows = await kit.prisma.pulseSnapshot.findMany({
      where: { sprintId },
      orderBy: { date: 'asc' },
    });
    return rows.map((row) => ({ ...row, date: row.date.toISOString().slice(0, 10) }));
  };

  /**
   * "Acme" of Anna with an active "Sprint 1" of `TKT`. By default 13 of 20 SP are left: on the
   * second Monday the Pulse is 79 because of the pace.
   * @param points the estimates of the issues of the sprint
   * @param done how many of the first issues are done
   * @param options `own: false` makes a sprint that the runs of this file must not take
   */
  const anAcme = async (points = [5, 2, 13], done = 2, { own = true } = {}) => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const orgUrl = `/api/organizations/${org.id}`;
    const project = `${orgUrl}/projects/TKT`;
    const send = (method: 'get' | 'post' | 'put' | 'patch', url: string, at = START) =>
      kit.send(method, url, anna.cookie).set('X-Takt-Now', at);

    const projectRes = await send('post', `${orgUrl}/projects`)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    const sprintRes = await send('post', `${project}/sprints`)
      .send({ name: 'Спринт', ...PERIOD })
      .expect(201);
    const sprintId = sprintRes.body.id as string;
    if (own) ownSprints.add(sprintId);
    const issues: { id: string; key: string }[] = [];
    for (const storyPoints of points) {
      const res = await send('post', `${project}/issues`)
        .send({ type: 'task', title: 'Задача', storyPoints })
        .expect(201);
      const issue = res.body as { id: string; key: string };
      await send('put', `${project}/issues/${issue.id}/backlog-position`)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      issues.push(issue);
    }
    await send('post', `${project}/sprints/${sprintId}/start`)
      .send({ goal: 'Цель', ...PERIOD })
      .expect(200);
    const setStatus = (index: number, status: 'todo' | 'done', at = START) =>
      send('patch', `${project}/issues/${issues[index]!.key}`, at).send({ status }).expect(200);
    for (let index = 0; index < done; index += 1) await setStatus(index, 'done');

    const block = async (index: number, at: string) => {
      await send('patch', `${project}/issues/${issues[index]!.key}`, at)
        .send({ status: 'in_progress' })
        .expect(200);
      await send('put', `${project}/issues/${issues[index]!.key}/blocker`, at)
        .send({ reason: 'Жду доступ', blockingIssueId: null })
        .expect(200);
    };
    const pulse = async (at: string) => {
      const res = await send('get', `${project}/sprints/${sprintId}/pulse`, at).expect(200);
      return sprintPulseResponseSchema.parse(res.body);
    };
    const complete = (at: string) =>
      send('post', `${project}/sprints/${sprintId}/complete`, at)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);
    const setTimeZone = (timezone: string, at: string) =>
      send('patch', orgUrl, at).send({ timezone }).expect(200);

    return {
      organizationId: org.id,
      projectId: projectRes.body.id as string,
      sprintId,
      setStatus,
      block,
      pulse,
      complete,
      setTimeZone,
    };
  };

  it('takes the snapshot of an active sprint at 18:00 and draws it on the next day', async () => {
    const acme = await anAcme();

    await runAt(MONDAY_1800);

    const [snapshot, ...more] = await snapshotsOf(acme.sprintId);
    expect(more).toEqual([]);
    expect(snapshot).toMatchObject({
      organizationId: acme.organizationId,
      date: '2038-01-11',
      score: 79,
      createdAt: new Date(MONDAY_1800),
    });
    expect(snapshot!.components).toHaveLength(5);
    expect(snapshot!.reasons).toEqual([expect.objectContaining({ kind: 'pace' })]);
    const { cardiogram } = await acme.pulse('2038-01-12T07:00:00Z');
    expect(cardiogram.days).toContainEqual({ date: '2038-01-11', score: 79, zone: 'skip' });
  });

  const datesAndScores = async (sprintId: string) =>
    (await snapshotsOf(sprintId)).map(({ date, score }) => [date, score]);

  /** The score of the saved Pulse and the day for which it was measured. */
  const savedPulseOf = async (sprintId: string) => {
    const row = await kit.prisma.sprintPulse.findUnique({ where: { sprintId } });
    return row && { day: row.day?.toISOString().slice(0, 10), score: row.score };
  };

  it('saves the Pulse of the snapshot for a sprint that nobody has opened', async () => {
    // Half of the work is done in the middle of the sprint.
    const acme = await anAcme([5, 5], 1);

    await runAt(MONDAY_1800);

    expect(await savedPulseOf(acme.sprintId)).toEqual({ day: '2038-01-11', score: 100 });
  });

  it('keeps the snapshot after a later event and shows the new score on the page', async () => {
    const acme = await anAcme([5, 5], 1);
    await runAt(MONDAY_1800);

    // 18:10 in Moscow.
    await acme.block(1, '2038-01-11T15:10:00Z');

    const { score, cardiogram } = await acme.pulse('2038-01-11T15:10:00Z');
    expect(score).toBe(76);
    expect(cardiogram.days).toContainEqual({ date: '2038-01-11', score: 76, zone: 'skip' });
    expect(await datesAndScores(acme.sprintId)).toEqual([['2038-01-11', 100]]);
  });

  it('takes only the sprints of this file from the shared database', async () => {
    const foreign = await anAcme([5, 5], 1, { own: false });
    const mine = await anAcme();

    await runAt(MONDAY_1800);

    expect(await snapshotsOf(foreign.sprintId)).toEqual([]);
    // The status change has left a row for the sprint, but nobody has measured its Pulse.
    expect(await savedPulseOf(foreign.sprintId)).toEqual({ day: undefined, score: null });
    expect(await datesAndScores(mine.sprintId)).toEqual([['2038-01-11', 79]]);
  });

  it('takes no snapshot on a Saturday', async () => {
    const acme = await anAcme();

    await runAt('2038-01-09T15:00:00Z');

    expect(await snapshotsOf(acme.sprintId)).toEqual([]);
  });

  it('takes no snapshot of a sprint completed before 18:00 and keeps the earlier ones', async () => {
    const acme = await anAcme();
    await runAt('2038-01-08T15:00:00Z');
    const friday = await snapshotsOf(acme.sprintId);
    // 15:00 in Moscow.
    await acme.complete('2038-01-11T12:00:00Z');

    await runAt(MONDAY_1800);

    expect(friday.map(({ date }) => date)).toEqual(['2038-01-08']);
    expect(await snapshotsOf(acme.sprintId)).toEqual(friday);
  });

  it('takes no snapshot for an archived project or a deleted organization', async () => {
    const [archived, deleted, live] = [await anAcme(), await anAcme(), await anAcme()];
    await kit.prisma.project.update({
      where: { id: archived.projectId },
      data: { archivedAt: new Date() },
    });
    await kit.prisma.organization.update({
      where: { id: deleted.organizationId },
      data: { deletedAt: new Date() },
    });

    await runAt(MONDAY_1800);

    expect(await snapshotsOf(archived.sprintId)).toEqual([]);
    expect(await snapshotsOf(deleted.sprintId)).toEqual([]);
    expect(await datesAndScores(live.sprintId)).toEqual([['2038-01-11', 79]]);
  });

  it('keeps the first snapshot of the day when it runs again after the score fell', async () => {
    const acme = await anAcme();
    await runAt(MONDAY_1800);
    const first = await snapshotsOf(acme.sprintId);
    // 18:10 in Moscow: one more issue is open again.
    await acme.setStatus(0, 'todo', '2038-01-11T15:10:00Z');

    await runAt('2038-01-11T15:15:00Z');

    expect((await acme.pulse('2038-01-11T15:15:00Z')).score).toBeLessThan(79);
    expect(first.map(({ score }) => score)).toEqual([79]);
    expect(await snapshotsOf(acme.sprintId)).toEqual(first);
  });

  it('keeps one snapshot when two runs go at the same time, and neither fails', async () => {
    const acme = await anAcme();
    const logged = vi.spyOn(Logger.prototype, 'error');

    await Promise.all([runAt(MONDAY_1800), runAt(MONDAY_1800)]);

    expect(await datesAndScores(acme.sprintId)).toEqual([['2038-01-11', 79]]);
    expect(logged.mock.calls.flat().join()).not.toContain(acme.sprintId);
    logged.mockRestore();
  });

  it('logs a sprint that fails, takes the others and takes it on the next run', async () => {
    const [web, tkt] = [await anAcme(), await anAcme()];
    const checkIns = app.get(PulseCheckIns, { strict: false });
    const reports = checkIns.reports.bind(checkIns);
    const failing = vi.spyOn(checkIns, 'reports').mockImplementation(async (sprintId, from, to) => {
      if (sprintId === web.sprintId) throw new Error('no connection');
      return reports(sprintId, from, to);
    });
    const logged = vi.spyOn(Logger.prototype, 'error');

    await runAt(MONDAY_1800);
    const afterFirst = [await datesAndScores(web.sprintId), await datesAndScores(tkt.sprintId)];
    failing.mockRestore();
    await runAt('2038-01-11T15:15:00Z');

    expect(afterFirst).toEqual([[], [['2038-01-11', 79]]]);
    expect(logged).toHaveBeenCalledWith(
      `Pulse snapshot of sprint ${web.sprintId} failed: no connection`,
    );
    expect(await datesAndScores(web.sprintId)).toEqual([['2038-01-11', 79]]);
    logged.mockRestore();
  });

  it('takes the snapshot on the next run after the zone moved east past 18:00', async () => {
    const acme = await anAcme();
    // 16:00 in Moscow is 22:00 in Tokyo.
    await acme.setTimeZone('Asia/Tokyo', '2038-01-11T13:00:00Z');

    await runAt('2038-01-11T13:00:00Z');

    expect(await datesAndScores(acme.sprintId)).toEqual([['2038-01-11', 79]]);
  });

  it('keeps the one snapshot of the day after the zone moved west', async () => {
    const acme = await anAcme();
    await runAt(MONDAY_1800);
    const first = await snapshotsOf(acme.sprintId);
    await acme.setTimeZone('America/New_York', '2038-01-11T15:30:00Z');
    await acme.setStatus(0, 'todo', '2038-01-11T15:30:00Z');

    // 18:00 in New York.
    await runAt('2038-01-11T23:00:00Z');

    expect(first.map(({ date, score }) => [date, score])).toEqual([['2038-01-11', 79]]);
    expect(await snapshotsOf(acme.sprintId)).toEqual(first);
  });
});
