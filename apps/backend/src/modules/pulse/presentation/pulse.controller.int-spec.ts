import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  checkInDigestResponseSchema,
  type SprintPulseResponse,
  sprintPulseResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import { PulseSnapshot } from '../domain/pulse-snapshot.js';
import { PrismaPulseSnapshots } from '../infrastructure/prisma-pulse-snapshots.js';

// 2027-01-04 is the Monday on which the sprint starts and 2027-01-11 is the next Monday. "Acme"
// lives in Europe/Moscow (UTC+3).
const START = '2027-01-04T07:00:00Z';
const WEDNESDAY = '2027-01-06T07:00:00Z';
const THURSDAY = '2027-01-07T07:00:00Z';
const FRIDAY = '2027-01-08T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const PERIOD = { startDate: '2027-01-04', endDate: '2027-01-17' };

const ANSWERS = { doneText: 'Сделал', planText: 'Сделаю', blockersText: null };

const codeOf = (body: unknown) => apiErrorSchema.parse(body).code;
/** The stuck issues that the Pulse names, or nothing when blockers are not a reason. */
const flowOf = (body: SprintPulseResponse) => body.reasons.find(({ kind }) => kind === 'flow');

interface PlannedIssue {
  points: number | null;
  /** The status the issue gets after the start of the sprint. It stays in `todo` without it. */
  status?: 'in_progress' | 'review' | 'done';
  /** When the status changes. */
  at?: string;
}

/** The days of "Sprint 1" after the Monday on which the tests read the Pulse. */
const FUTURE_DAYS = ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'].map((date) => ({
  date,
  score: null,
  zone: null,
}));

/** 10 of 20 SP are done, so on the second Monday every component is 1. */
const HEALTHY: PlannedIssue[] = [
  { points: 5, status: 'done' },
  { points: 5, status: 'done' },
  { points: 5 },
  { points: 5 },
];

describe('GET /sprints/:sprintId/pulse (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Acme" with the Owner Oleg outside the projects, Anna (Admin of the organization and Lead of
   * `TKT` and `WEB`), Boris and Vera (Members of `TKT`) and Gleb (Member outside the projects).
   */
  const world = async () => {
    const [oleg, anna, boris, vera, gleb] = await Promise.all(
      ['Олег', 'Анна', 'Борис', 'Вера', 'Глеб'].map((name) => kit.signUp({ name })),
    );
    const org = await kit.createOrganization(oleg!.cookie);
    await kit.addMember(org.id, anna!.email, 'admin');
    for (const person of [boris!, vera!, gleb!]) {
      await kit.addMember(org.id, person.email, 'member');
    }
    const project = (key: string) => `/api/organizations/${org.id}/projects/${key}`;
    for (const key of ['TKT', 'WEB']) {
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna!.cookie)
        .send({ name: key, key })
        .expect(201);
    }
    const addToProject = async (email: string, role: 'member' | 'viewer') => {
      const membershipId = await kit.membershipIdOf(org.id, email);
      await kit
        .send('post', `${project('TKT')}/members`, anna!.cookie)
        .send({ membershipId, role, scrumRole: 'developer' })
        .expect(201);
    };
    await addToProject(boris!.email, 'member');
    await addToProject(vera!.email, 'member');
    const removeFromProject = async (email: string) => {
      const membershipId = await kit.membershipIdOf(org.id, email);
      await kit
        .send('delete', `${project('TKT')}/members/${membershipId}`, anna!.cookie)
        .expect(204);
    };

    const createIssue = async (points: number | null, key = 'TKT', at = START) => {
      const res = await kit
        .send('post', `${project(key)}/issues`, anna!.cookie)
        .set('X-Takt-Now', at)
        .send({ type: 'task', title: 'Задача', storyPoints: points })
        .expect(201);
      return res.body as { id: string; key: string };
    };
    const change = (ref: string, changes: object, at = START) =>
      kit
        .send('patch', `${project(ref.split('-')[0]!)}/issues/${ref}`, anna!.cookie)
        .set('X-Takt-Now', at)
        .send(changes)
        .expect(200);
    /** Moves the issue into the sprint, or into the backlog with `null`. */
    const place = (issueId: string, sprintId: string | null, key = 'TKT', at = START) =>
      kit
        .send('put', `${project(key)}/issues/${issueId}/backlog-position`, anna!.cookie)
        .set('X-Takt-Now', at)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
    const block = (ref: string, at: string) =>
      kit
        .send('put', `${project('TKT')}/issues/${ref}/blocker`, boris!.cookie)
        .set('X-Takt-Now', at)
        .send({ reason: 'Жду доступ', blockingIssueId: null })
        .expect(200);

    const planSprint = async (key = 'TKT') => {
      const res = await kit
        .send('post', `${project(key)}/sprints`, anna!.cookie)
        .send({ name: 'Спринт', ...PERIOD })
        .expect(201);
      return res.body.id as string;
    };
    /** Starts a sprint with the issues on its first day and then moves their statuses. */
    const activeSprint = async (planned: PlannedIssue[] = HEALTHY, key = 'TKT') => {
      const sprintId = await planSprint(key);
      const issues = [];
      for (const { points } of planned) {
        const issue = await createIssue(points, key);
        await place(issue.id, sprintId, key);
        issues.push(issue);
      }
      await kit
        .send('post', `${project(key)}/sprints/${sprintId}/start`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ goal: 'Цель', ...PERIOD })
        .expect(200);
      for (const [index, { status, at }] of planned.entries()) {
        if (status !== undefined) await change(issues[index]!.key, { status }, at);
      }
      return { sprintId, issues };
    };
    const completeSprint = (sprintId: string) =>
      kit
        .send('post', `${project('TKT')}/sprints/${sprintId}/complete`, anna!.cookie)
        .set('X-Takt-Now', MONDAY)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);
    const checkIn = (cookie: string[], sprintId: string, confidence: number, at = MONDAY) =>
      kit
        .send('post', `${project('TKT')}/sprints/${sprintId}/check-ins`, cookie)
        .set('X-Takt-Now', at)
        .send({ ...ANSWERS, confidence })
        .expect(201);

    const request = (cookie: string[], sprintId: string, at = MONDAY) =>
      kit.send('get', `${project('TKT')}/sprints/${sprintId}/pulse`, cookie).set('X-Takt-Now', at);
    const digest = async (sprintId: string) => {
      const res = await kit
        .send('get', `${project('TKT')}/sprints/${sprintId}/check-ins`, anna!.cookie)
        .set('X-Takt-Now', MONDAY)
        .expect(200);
      return checkInDigestResponseSchema.parse(res.body);
    };
    /** Saves the snapshot that the daily job takes at 18:00 in Moscow. */
    const takeSnapshot = (sprintId: string, date: string, score: number) =>
      new PrismaPulseSnapshots(app.get(PrismaService)).add(
        PulseSnapshot.restore({
          id: newId(),
          organizationId: org.id,
          sprintId,
          date: CalendarDate.parse(date),
          score,
          components: [],
          reasons: [],
          createdAt: new Date(`${date}T15:00:00Z`),
        }),
      );

    /** The Pulse that Anna reads. */
    const pulse = async (sprintId: string, at = MONDAY) => {
      const res = await request(anna!.cookie, sprintId, at).expect(200);
      return sprintPulseResponseSchema.parse(res.body);
    };

    return {
      oleg: oleg!,
      anna: anna!,
      boris: boris!,
      vera: vera!,
      gleb: gleb!,
      addToProject,
      removeFromProject,
      createIssue,
      change,
      place,
      block,
      planSprint,
      activeSprint,
      completeSprint,
      checkIn,
      digest,
      request,
      takeSnapshot,
      pulse,
    };
  };

  it('scores a healthy sprint 100 in the steady zone', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();

    expect(await w.pulse(sprintId)).toMatchObject({ score: 100, zone: 'steady' });
  });

  it('counts the same participants as the check-in digest', async () => {
    const w = await world();
    await w.addToProject(w.gleb.email, 'viewer');
    const { sprintId } = await w.activeSprint();
    await w.checkIn(w.boris.cookie, sprintId, 4);

    const { reasons } = await w.pulse(sprintId);
    const digest = await w.digest(sprintId);

    // Anna, Boris and Vera: not the Owner outside the project and not the Viewer of it.
    expect(reasons).toContainEqual({ kind: 'participation', authors: 1, participants: 3, days: 2 });
    expect(digest.missing.map(({ name }) => name)).toEqual(['Анна', 'Вера']);
  });

  it('gives the weights of the components without check-ins and no reasons', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();

    const { components, reasons } = await w.pulse(sprintId);

    expect(components).toEqual([
      { kind: 'pace', value: 1, weight: expect.closeTo(0.35 / 0.85) },
      { kind: 'scope', value: 1, weight: expect.closeTo(0.2 / 0.85) },
      { kind: 'flow', value: 1, weight: expect.closeTo(0.2 / 0.85) },
      { kind: 'wip', value: 1, weight: expect.closeTo(0.1 / 0.85) },
      { kind: 'confidence', value: null, weight: null },
    ]);
    expect(reasons).toEqual([]);
  });

  it('explains the lag of the pace in the middle of the sprint', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 2, status: 'done' },
      { points: 13 },
    ]);

    const { reasons } = await w.pulse(sprintId);

    expect(reasons).toEqual([{ kind: 'pace', unit: 'points', lag: expect.closeTo(0.15), size: 3 }]);
  });

  it('explains the added and the removed scope', async () => {
    const w = await world();
    // 20 SP are committed and 15 of them are done, so the pace stays on plan after the changes.
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 5, status: 'done' },
      { points: 5, status: 'done' },
      { points: 5 },
    ]);
    await w.place(issues[3]!.id, null);
    const extra = await w.createIssue(3);
    await w.place(extra.id, sprintId);

    const { reasons } = await w.pulse(sprintId);

    expect(reasons).toEqual([
      {
        kind: 'scope',
        unit: 'points',
        added: { size: 3, share: 0.15 },
        removed: { size: 5, share: 0.25 },
      },
    ]);
  });

  it('names the issue among the reasons once it is blocked, with its current title', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'in_progress', at: FRIDAY },
      { points: 5, status: 'done' },
      { points: 5, status: 'done' },
      { points: 5 },
    ]);
    const [form] = issues;
    await w.change(form!.key, { title: 'Форма входа' });
    expect((await w.pulse(sprintId)).reasons).toEqual([]);

    await w.block(form!.key, MONDAY);

    const blocked = { id: form!.id, key: 'TKT-1', title: 'Форма входа', state: 'blocked' };
    expect((await w.pulse(sprintId)).reasons).toEqual([
      { kind: 'flow', quietDays: 2, issues: [blocked] },
    ]);

    await w.change(form!.key, { title: 'Вход по почте' }, MONDAY);

    expect((await w.pulse(sprintId)).reasons).toEqual([
      { kind: 'flow', quietDays: 2, issues: [{ ...blocked, title: 'Вход по почте' }] },
    ]);
  });

  it('names every stuck issue, the blocked one first and then by number', async () => {
    const w = await world();
    // TKT-2, TKT-7 and TKT-10 are in progress since the first day of the sprint.
    const { sprintId, issues } = await w.activeSprint(
      Array.from({ length: 10 }, (_, index) =>
        [1, 6, 9].includes(index) ? { points: 1, status: 'in_progress' } : { points: 1 },
      ),
    );
    await w.block(issues[6]!.key, MONDAY);

    expect(flowOf(await w.pulse(sprintId))).toMatchObject({
      quietDays: 2,
      issues: [
        { key: 'TKT-7', state: 'blocked' },
        { key: 'TKT-2', state: 'stale' },
        { key: 'TKT-10', state: 'stale' },
      ],
    });
  });

  it('counts the overloaded people without naming them', async () => {
    const w = await world();
    const [boris, vera] = await Promise.all(
      [w.boris, w.vera].map(({ email }) => kit.prisma.user.findUniqueOrThrow({ where: { email } })),
    );
    const { sprintId, issues } = await w.activeSprint(
      Array.from({ length: 4 }, () => ({ points: 5 })),
    );
    for (const [index, { key }] of issues.entries()) {
      const assigneeId = index < 3 ? boris!.id : vera!.id;
      await w.change(key, { assigneeId, status: 'in_progress' }, MONDAY);
    }

    const res = await w.request(w.anna.cookie, sprintId).expect(200);

    const { reasons } = sprintPulseResponseSchema.parse(res.body);
    expect(reasons.find(({ kind }) => kind === 'wip')).toEqual({
      kind: 'wip',
      people: 1,
      limit: 2,
    });
    expect(res.text).not.toContain(boris!.id);
    expect(res.text).not.toContain(boris!.name);
  });

  it('explains a confident but silent team with the participation', async () => {
    const w = await world();
    // Five members of the project may check in.
    await w.addToProject(w.gleb.email, 'member');
    await w.addToProject(w.oleg.email, 'member');
    const { sprintId } = await w.activeSprint();

    await w.checkIn(w.boris.cookie, sprintId, 5);

    expect((await w.pulse(sprintId)).reasons).toEqual([
      { kind: 'participation', authors: 1, participants: 5, days: 2 },
    ]);
  });

  it('names only the three largest reasons of four', async () => {
    const w = await world();
    // Nothing is done, so the pace loses the most.
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'in_progress' },
      { points: 5 },
      { points: 5 },
      { points: 5 },
    ]);
    await w.block(issues[0]!.key, MONDAY);
    const extra = await w.createIssue(8);
    await w.place(extra.id, sprintId);
    await w.checkIn(w.boris.cookie, sprintId, 1);

    const { components, reasons } = await w.pulse(sprintId);

    // The confidence has also taken enough to be a reason, but it is the smallest loss.
    const confidence = components.find(({ kind }) => kind === 'confidence');
    expect(confidence?.value).toBeCloseTo(0.1);
    expect(reasons.map(({ kind }) => kind)).toEqual(['pace', 'scope', 'flow']);
  });

  it('scores 79 when 13 of 20 SP are left in the middle of the sprint', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 2, status: 'done' },
      { points: 13 },
    ]);

    expect(await w.pulse(sprintId)).toMatchObject({ score: 79, zone: 'skip' });
  });

  it('scores 35 when nothing is done and the only issue in progress is blocked', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'in_progress', at: FRIDAY },
      { points: 5 },
    ]);
    await w.block(issues[0]!.key, MONDAY);

    expect(await w.pulse(sprintId)).toMatchObject({ score: 35, zone: 'arrhythmia' });
  });

  it('lowers the score on the next request after an issue is blocked', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([
      ...HEALTHY,
      { points: null, status: 'in_progress', at: FRIDAY },
    ]);
    expect((await w.pulse(sprintId)).score).toBe(100);

    await w.block(issues[4]!.key, MONDAY);

    expect((await w.pulse(sprintId)).score).toBeLessThan(100);
  });

  it('scores 60 when every issue has left the sprint', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([{ points: 5 }, { points: 5 }]);

    for (const issue of issues) await w.place(issue.id, null);

    expect(await w.pulse(sprintId)).toMatchObject({ score: 60, zone: 'skip' });
  });

  it('does not count the changes of the scope that were undone', async () => {
    const w = await world();
    // 20 SP are committed and 10 of them are done.
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 5, status: 'done' },
      { points: 3 },
      { points: 2 },
      { points: 5 },
    ]);
    const [, , estimated, , returned] = issues;

    await w.place(returned!.id, null);
    // Without the return, the removed issue would lower the score.
    expect((await w.pulse(sprintId)).score).toBeLessThan(100);
    await w.place(returned!.id, sprintId);
    const extra = await w.createIssue(8);
    await w.place(extra.id, sprintId);
    await w.place(extra.id, null);
    await w.change(estimated!.key, { storyPoints: 5 });
    await w.change(estimated!.key, { storyPoints: 3 });

    expect(await w.pulse(sprintId)).toMatchObject({ score: 100, zone: 'steady' });
  });

  it('calls an issue of Monday stale on Thursday but not on Wednesday', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 5, status: 'in_progress' },
    ]);

    expect((await w.pulse(sprintId, WEDNESDAY)).score).toBe(100);
    expect(await w.pulse(sprintId, THURSDAY)).toMatchObject({ score: 76, zone: 'skip' });

    await w.change(issues[1]!.key, { status: 'review' }, THURSDAY);

    expect((await w.pulse(sprintId, THURSDAY)).score).toBe(100);
  });

  it('scores 93 with the check-ins of the last two working days', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();
    await w.checkIn(w.boris.cookie, sprintId, 1, THURSDAY);
    await w.checkIn(w.boris.cookie, sprintId, 4, FRIDAY);
    await w.checkIn(w.boris.cookie, sprintId, 2);
    await w.checkIn(w.anna.cookie, sprintId, 3);

    expect(await w.pulse(sprintId)).toMatchObject({ score: 93, zone: 'steady' });
  });

  // A participation of 1/4 is right. With a confidence of 1 it gives 86, and 1/3, without Oleg in
  // the count, would give 87. With 5 it gives 97, and 1/5, with the Viewer Gleb, would give 96.
  it.each([
    [1, 86],
    [5, 97],
  ])(
    'counts an Owner outside the project as a participant only after the check-in with a confidence of %i',
    async (confidence, score) => {
      const w = await world();
      await w.addToProject(w.gleb.email, 'viewer');
      const { sprintId } = await w.activeSprint();
      expect((await w.pulse(sprintId)).score).toBe(100);

      await w.checkIn(w.oleg.cookie, sprintId, confidence);

      expect((await w.pulse(sprintId)).score).toBe(score);
    },
  );

  it('counts the check-in of an author who has been removed from the project', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();
    await w.checkIn(w.boris.cookie, sprintId, 5);

    await w.removeFromProject(w.boris.email);

    // A participation of 1/3 gives 97; 1/2, without Boris in the count, would give 98.
    expect((await w.pulse(sprintId)).score).toBe(97);
  });

  it('shows a Viewer the same Pulse as the others', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 2, status: 'done' },
      { points: 13 },
    ]);

    const res = await w.request(w.gleb.cookie, sprintId).expect(200);

    expect(res.body).toMatchObject({ score: 79, zone: 'skip' });
    expect(res.body).toEqual(await w.pulse(sprintId));
  });

  it('gives the snapshots of the past days and the score of today in the cardiogram', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 2, status: 'done' },
      { points: 13 },
    ]);
    await w.takeSnapshot(sprintId, '2027-01-04', 100);
    await w.takeSnapshot(sprintId, '2027-01-05', 92);
    await w.takeSnapshot(sprintId, '2027-01-06', 84);
    await w.takeSnapshot(sprintId, '2027-01-08', 72);

    const { cardiogram } = await w.pulse(sprintId);

    expect(cardiogram).toEqual({
      today: '2027-01-11',
      days: [
        { date: '2027-01-04', score: 100, zone: 'steady' },
        { date: '2027-01-05', score: 92, zone: 'steady' },
        { date: '2027-01-06', score: 84, zone: 'steady' },
        { date: '2027-01-07', score: null, zone: null },
        { date: '2027-01-08', score: 72, zone: 'skip' },
        { date: '2027-01-11', score: 79, zone: 'skip' },
        ...FUTURE_DAYS,
      ],
    });
  });

  it('has a score only for today on the first day of the sprint', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();

    const { score, cardiogram } = await w.pulse(sprintId, START);

    expect(cardiogram.days).toHaveLength(10);
    expect(cardiogram.days.filter((day) => day.score !== null)).toEqual([
      { date: '2027-01-04', score, zone: 'steady' },
    ]);
  });

  it('shows the live score for today after the score has dropped below the snapshot', async () => {
    const w = await world();
    const { sprintId, issues } = await w.activeSprint([
      { points: 5, status: 'done' },
      { points: 2, status: 'done' },
      { points: 13, status: 'in_progress', at: FRIDAY },
    ]);
    // 18:00 in Moscow.
    expect((await w.pulse(sprintId, '2027-01-11T15:00:00Z')).score).toBe(79);
    await w.takeSnapshot(sprintId, '2027-01-11', 79);
    await w.block(issues[2]!.key, '2027-01-11T16:00:00Z');

    const { score, cardiogram } = await w.pulse(sprintId, '2027-01-11T16:00:00Z');

    expect(score).toBe(56);
    expect(cardiogram.days).toContainEqual({ date: '2027-01-11', score: 56, zone: 'skip' });
  });

  it('gives a Viewer the same cardiogram as the others', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint();
    await w.takeSnapshot(sprintId, '2027-01-08', 72);

    const res = await w.request(w.gleb.cookie, sprintId).expect(200);

    const { cardiogram } = sprintPulseResponseSchema.parse(res.body);
    expect(cardiogram.days).toContainEqual({ date: '2027-01-08', score: 72, zone: 'skip' });
    expect(cardiogram).toEqual((await w.pulse(sprintId)).cardiogram);
  });

  it('answers 409 for a completed and for a planned sprint', async () => {
    const w = await world();
    const { sprintId: completed } = await w.activeSprint();
    await w.completeSprint(completed);
    const planned = await w.planSprint();

    for (const sprintId of [completed, planned]) {
      const res = await w.request(w.anna.cookie, sprintId).expect(409);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_ACTIVE');
    }
  });

  it('answers 404 for a sprint of another project', async () => {
    const w = await world();
    const { sprintId } = await w.activeSprint(HEALTHY, 'WEB');

    const res = await w.request(w.anna.cookie, sprintId).expect(404);

    expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
  });
});
