import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, sprintReplayResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { newId } from '../../../shared/domain/id.js';
import { PulseSnapshot } from '../../pulse/domain/pulse-snapshot.js';
import { PrismaPulseSnapshots } from '../../pulse/infrastructure/prisma-pulse-snapshots.js';

// The organization works in Europe/Moscow (UTC+3), from Monday to Friday.
const START = '2027-01-04T07:00:00Z';
const NEXT_MONDAY = '2027-01-11T09:00:00Z';
const FRIDAY_AFTERNOON = '2027-01-15T12:00:00Z';
const PERIOD = { startDate: '2027-01-04', endDate: '2027-01-17' };

const codeOf = (body: unknown) => apiErrorSchema.parse(body).code;
const emptyDay = (date: string) => ({ date, score: null, zone: null });

describe('GET .../sprints/:sprintNumber/retro/replay (integration)', () => {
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
   * "Acme" with Boris (Owner outside `TKT`), Anna (Admin, Lead of `TKT`) and Gleb (Member outside
   * `TKT`, so an implicit Viewer).
   */
  const world = async () => {
    const [boris, anna, gleb] = await Promise.all(
      ['Борис', 'Анна', 'Глеб'].map((name) => kit.signUp({ name })),
    );
    const org = await kit.createOrganization(boris!.cookie);
    await kit.addMember(org.id, anna!.email, 'admin');
    await kit.addMember(org.id, gleb!.email, 'member');
    const project = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna!.cookie)
      .send({ name: 'Takt', key: 'TKT' })
      .expect(201);

    const planSprint = async () => {
      const res = await kit
        .send('post', `${project}/sprints`, anna!.cookie)
        .send({ name: 'Спринт', ...PERIOD })
        .expect(201);
      return (res.body as { id: string }).id;
    };
    /** Plans a sprint with one issue and starts it on Monday 4 January. */
    const activeSprint = async () => {
      const sprintId = await planSprint();
      const issue = await kit
        .send('post', `${project}/issues`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ type: 'task', title: 'Задача', storyPoints: 5 })
        .expect(201);
      await kit
        .send('put', `${project}/issues/${issue.body.id}/backlog-position`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      await kit
        .send('post', `${project}/sprints/${sprintId}/start`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ goal: 'Цель', ...PERIOD })
        .expect(200);
      return sprintId;
    };
    const completeSprint = (sprintId: string, at = NEXT_MONDAY) =>
      kit
        .send('post', `${project}/sprints/${sprintId}/complete`, anna!.cookie)
        .set('X-Takt-Now', at)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);
    /** Noon in Moscow of a day, the time of most actions. */
    const noonOf = (day: string) => `${day}T09:00:00Z`;
    const createIssue = async (title: string, createdAt = START) => {
      const res = await kit
        .send('post', `${project}/issues`, anna!.cookie)
        .set('X-Takt-Now', createdAt)
        .send({ type: 'task', title, storyPoints: 1 })
        .expect(201);
      return (res.body as { id: string }).id;
    };
    const toSprint = (issueId: string, sprintId: string | null, moment = START) =>
      kit
        .send('put', `${project}/issues/${issueId}/backlog-position`, anna!.cookie)
        .set('X-Takt-Now', moment)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
    const start = (sprintId: string) =>
      kit
        .send('post', `${project}/sprints/${sprintId}/start`, anna!.cookie)
        .set('X-Takt-Now', START)
        .send({ goal: 'Цель', ...PERIOD })
        .expect(200);
    /** Sends a change of an issue at a time; `path` is relative to the issue. */
    const change = (
      method: 'put' | 'patch' | 'delete',
      ref: string,
      path: string,
      moment: string,
    ) =>
      kit.send(method, `${project}/issues/${ref}${path}`, anna!.cookie).set('X-Takt-Now', moment);
    const move = (ref: string, status: string, moment: string) =>
      change('put', ref, '/board-status', moment).send({ status }).expect(204);
    const checkIn = (cookie: string[], sprintId: string, confidence: number, at: string) =>
      kit
        .send('post', `${project}/sprints/${sprintId}/check-ins`, cookie)
        .set('X-Takt-Now', at)
        .send({
          doneText: 'Сделал',
          planText: 'Сделаю',
          blockersText: null,
          confidence,
          linkedIssueIds: [],
        })
        .expect(201);
    /** Sets the saved final Pulse, or removes it as for a sprint completed before the Pulse. */
    const setFinalPulse = (sprintId: string, final: { score: number; zone: 'skip' } | null) =>
      kit.prisma.sprint.update({
        where: { id: sprintId },
        data: { finalPulseScore: final?.score ?? null, finalPulseZone: final?.zone ?? null },
      });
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
    const request = (cookie: string[], number: number | string = 1) =>
      kit.send('get', `${project}/sprints/${number}/retro/replay`, cookie);
    /** The replay that Anna reads. */
    const replay = async () =>
      sprintReplayResponseSchema.parse((await request(anna!.cookie).expect(200)).body);

    const block = (ref: string, moment: string, reason = 'Жду доступ') =>
      change('put', ref, '/blocker', moment).send({ reason, blockingIssueId: null }).expect(200);
    const unblock = (ref: string, moment: string) =>
      change('delete', ref, '/blocker', moment).expect(200);

    return {
      org,
      boris: boris!,
      anna: anna!,
      gleb: gleb!,
      planSprint,
      activeSprint,
      noonOf,
      createIssue,
      toSprint,
      start,
      change,
      move,
      block,
      unblock,
      completeSprint,
      checkIn,
      setFinalPulse,
      takeSnapshot,
      request,
      replay,
    };
  };

  it('gives the graph of a sprint completed before its end, with a gap and empty days', async () => {
    const w = await world();
    const sprintId = await w.activeSprint();
    for (const [date, score] of [
      ['2027-01-04', 100],
      ['2027-01-05', 92],
      ['2027-01-06', 84],
      ['2027-01-08', 72],
    ] as const) {
      await w.takeSnapshot(sprintId, date, score);
    }
    await w.completeSprint(sprintId);
    await w.setFinalPulse(sprintId, { score: 76, zone: 'skip' });

    await expect(w.replay()).resolves.toEqual({
      completedOn: '2027-01-11',
      cardiogram: {
        days: [
          { date: '2027-01-04', score: 100, zone: 'steady' },
          { date: '2027-01-05', score: 92, zone: 'steady' },
          { date: '2027-01-06', score: 84, zone: 'steady' },
          emptyDay('2027-01-07'),
          { date: '2027-01-08', score: 72, zone: 'skip' },
          { date: '2027-01-11', score: 76, zone: 'skip' },
          emptyDay('2027-01-12'),
          emptyDay('2027-01-13'),
          emptyDay('2027-01-14'),
          emptyDay('2027-01-15'),
        ],
      },
      confidenceTrend: [],
      stalled: { quietDays: 2, total: 0, issues: [] },
      blocked: { total: 0, issues: [] },
    });
  });

  it('refuses an active and a planned sprint with 409 SPRINT_NOT_COMPLETED', async () => {
    const w = await world();
    await w.activeSprint();
    await w.planSprint();

    for (const number of [1, 2]) {
      const res = await w.request(w.anna.cookie, number).expect(409);
      expect(codeOf(res.body)).toBe('SPRINT_NOT_COMPLETED');
    }
  });

  it.each(['99', 'abc', '0'])('answers 404 SPRINT_NOT_FOUND for sprint %s', async (number) => {
    const w = await world();
    await w.completeSprint(await w.activeSprint());

    const res = await w.request(w.anna.cookie, number).expect(404);

    expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
  });

  it('gives an implicit Viewer the same replay as the Lead', async () => {
    const w = await world();
    await w.completeSprint(await w.activeSprint());

    const viewed = await w.request(w.gleb.cookie).expect(200);

    expect(sprintReplayResponseSchema.parse(viewed.body)).toEqual(await w.replay());
  });

  it('hides an organization from a person outside it', async () => {
    const w = await world();
    await w.completeSprint(await w.activeSprint());
    const olga = await kit.signUp({ name: 'Ольга' });

    const res = await w.request(olga.cookie).expect(404);

    expect(codeOf(res.body)).toBe('ORGANIZATION_NOT_FOUND');
  });

  it('hides a project of another organization in the address', async () => {
    const w = await world();
    const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
    await kit
      .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
      .send({ name: 'Beta', key: 'BET' })
      .expect(201);
    const betSprint = await kit
      .send('post', `/api/organizations/${beta.id}/projects/BET/sprints`, w.anna.cookie)
      .send({ name: 'Спринт 1', ...PERIOD })
      .expect(201);
    await kit.prisma.sprint.update({
      where: { id: (betSprint.body as { id: string }).id },
      data: { status: 'completed' },
    });

    const res = await kit
      .send(
        'get',
        `/api/organizations/${w.org.id}/projects/BET/sprints/1/retro/replay`,
        w.anna.cookie,
      )
      .expect(404);

    expect(codeOf(res.body)).toBe('PROJECT_NOT_FOUND');
  });

  it('gives the completion day the final Pulse when there is no snapshot of that day', async () => {
    const w = await world();
    const sprintId = await w.activeSprint();
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await w.setFinalPulse(sprintId, { score: 76, zone: 'skip' });

    const { cardiogram } = await w.replay();

    expect(cardiogram?.days.at(-1)).toEqual({ date: '2027-01-15', score: 76, zone: 'skip' });
  });

  it('gives the completion day its snapshot when there is no final Pulse', async () => {
    const w = await world();
    const sprintId = await w.activeSprint();
    await w.takeSnapshot(sprintId, '2027-01-14', 80);
    await w.takeSnapshot(sprintId, '2027-01-15', 79);
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await w.setFinalPulse(sprintId, null);

    const { cardiogram } = await w.replay();

    expect(cardiogram?.days.at(-1)).toEqual({ date: '2027-01-15', score: 79, zone: 'skip' });
  });

  it('gives no graph to a sprint without any score', async () => {
    const w = await world();
    const sprintId = await w.activeSprint();
    await w.completeSprint(sprintId);
    await w.setFinalPulse(sprintId, null);

    await expect(w.replay()).resolves.toMatchObject({ cardiogram: null });
  });

  it('keeps a check-in of a day that is later than the completion day in the trend', async () => {
    const w = await world();
    const setTimeZone = (timezone: string) =>
      kit.prisma.organization.update({ where: { id: w.org.id }, data: { timezone } });
    await setTimeZone('Asia/Tokyo');
    const sprintId = await w.activeSprint();
    // 10:00 of 11 January and 08:00 of 12 January in Tokyo.
    await w.checkIn(w.anna.cookie, sprintId, 4, '2027-01-11T01:00:00Z');
    await w.checkIn(w.boris.cookie, sprintId, 2, '2027-01-11T23:00:00Z');
    await setTimeZone('America/New_York');
    // 18:30 of 11 January in New York.
    await w.completeSprint(sprintId, '2027-01-11T23:30:00Z');

    const replay = await w.replay();

    expect(replay.completedOn).toBe('2027-01-11');
    expect(replay.confidenceTrend).toEqual([
      { date: '2027-01-11', averageConfidence: 4 },
      { date: '2027-01-12', averageConfidence: 2 },
    ]);
  });

  it('gives the stalled issues of the sprint by the rule of the board', async () => {
    const w = await world();
    const sprintId = await w.planSprint();
    // TKT-1 to TKT-4.
    const ids: string[] = [];
    for (const title of ['Два застоя', 'Недавно в работе', 'Давно в работе', 'Ждала']) {
      ids.push(await w.createIssue(title, '2026-12-14T09:00:00Z'));
    }
    await w
      .change('patch', 'TKT-3', '', '2026-12-21T09:00:00Z')
      .send({ status: 'in_progress' })
      .expect(200);
    for (const id of ids) await w.toSprint(id, sprintId);
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', w.noonOf('2027-01-04'));
    await w.move('TKT-1', 'review', w.noonOf('2027-01-07'));
    await w.move('TKT-3', 'done', w.noonOf('2027-01-08'));
    await w.move('TKT-2', 'in_progress', w.noonOf('2027-01-13'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { stalled } = await w.replay();

    expect(stalled).toEqual({
      quietDays: 2,
      total: 2,
      issues: [
        { key: 'TKT-1', title: 'Два застоя', deleted: false, aging: { days: 6, level: 'high' } },
        {
          key: 'TKT-3',
          title: 'Давно в работе',
          deleted: false,
          aging: { days: 4, level: 'medium' },
        },
      ],
    });
  });

  it('gives the stalled issues of a sprint completed before the Pulse and the check-ins', async () => {
    const w = await world();
    const sprintId = await w.activeSprint();
    await w.move('TKT-1', 'in_progress', w.noonOf('2027-01-04'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await w.setFinalPulse(sprintId, null);

    const replay = await w.replay();

    expect(replay.cardiogram).toBeNull();
    expect(replay.confidenceTrend).toEqual([]);
    expect(replay.stalled.issues).toMatchObject([{ key: 'TKT-1' }]);
  });

  it('gives a usual sprint its completion day, graph, trend and both lists', async () => {
    const w = await world();
    const sprintId = await w.planSprint();
    for (const title of ['Форма входа', 'Описать API']) {
      await w.toSprint(await w.createIssue(title), sprintId);
    }
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', w.noonOf('2027-01-04'));
    await w.block('TKT-2', w.noonOf('2027-01-05'));
    await w.unblock('TKT-2', w.noonOf('2027-01-06'));
    await w.takeSnapshot(sprintId, '2027-01-04', 100);
    await w.checkIn(w.anna.cookie, sprintId, 4, w.noonOf('2027-01-05'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const replay = await w.replay();

    expect(replay.completedOn).toBe('2027-01-15');
    expect(replay.cardiogram?.days).toHaveLength(10);
    expect(replay.confidenceTrend[0]).toEqual({ date: '2027-01-05', averageConfidence: 4 });
    expect(replay.stalled).toMatchObject({ total: 1, issues: [{ key: 'TKT-1' }] });
    expect(replay.blocked).toEqual({
      total: 1,
      issues: [{ key: 'TKT-2', title: 'Описать API', deleted: false, days: 2 }],
    });
  });

  it('adds up blocks with a shared day and a change of the reason', async () => {
    const w = await world();
    const sprintId = await w.planSprint();
    for (const title of ['Две блокировки', 'Новая причина']) {
      await w.toSprint(await w.createIssue(title), sprintId);
    }
    await w.start(sprintId);
    await w.block('TKT-1', w.noonOf('2027-01-05'));
    await w.unblock('TKT-1', w.noonOf('2027-01-06'));
    await w.block('TKT-1', '2027-01-06T12:00:00Z');
    await w.unblock('TKT-1', w.noonOf('2027-01-07'));
    await w.block('TKT-2', w.noonOf('2027-01-05'));
    await w.block('TKT-2', w.noonOf('2027-01-06'), 'Жду ревью');
    await w.unblock('TKT-2', w.noonOf('2027-01-07'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { blocked } = await w.replay();

    expect(blocked.issues).toMatchObject([
      { key: 'TKT-1', days: 3 },
      { key: 'TKT-2', days: 3 },
    ]);
  });

  it('counts a block in To Do and stops it in Done', async () => {
    const w = await world();
    const sprintId = await w.planSprint();
    for (const title of ['В To Do', 'Выполнена']) {
      await w.toSprint(await w.createIssue(title), sprintId);
    }
    await w.start(sprintId);
    await w.block('TKT-2', w.noonOf('2027-01-04'));
    await w.move('TKT-2', 'done', w.noonOf('2027-01-05'));
    await w.block('TKT-1', w.noonOf('2027-01-12'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { blocked } = await w.replay();

    expect(blocked.issues).toMatchObject([
      { key: 'TKT-1', days: 4 },
      { key: 'TKT-2', days: 2 },
    ]);
  });

  /** A sprint with one issue per title that is planned and not started yet. */
  const plannedWith = async (w: Awaited<ReturnType<typeof world>>, ...titles: string[]) => {
    const sprintId = await w.planSprint();
    for (const title of titles) await w.toSprint(await w.createIssue(title), sprintId);
    return sprintId;
  };

  it('counts both numbers of an issue from the day it was added to the sprint', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Из коммита');
    const lateId = await w.createIssue('Добавлена позже');
    await w.change('patch', 'TKT-2', '', START).send({ status: 'in_progress' }).expect(200);
    await w.block('TKT-2', START);
    await w.start(sprintId);
    await w.toSprint(lateId, sprintId, w.noonOf('2027-01-11'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { stalled, blocked } = await w.replay();

    expect(stalled.issues).toMatchObject([{ key: 'TKT-2', aging: { days: 4 } }]);
    expect(blocked.issues).toMatchObject([{ key: 'TKT-2', days: 5 }]);
  });

  it('counts only the stays of an issue that was removed and returned', async () => {
    const w = await world();
    const sprintId = await w.planSprint();
    const issueId = await w.createIssue('Убрана и возвращена');
    await w.toSprint(issueId, sprintId);
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', START);
    await w.block('TKT-1', START);
    await w.toSprint(issueId, null, w.noonOf('2027-01-06'));
    await w.toSprint(issueId, sprintId, w.noonOf('2027-01-14'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { stalled, blocked } = await w.replay();

    expect(stalled.issues).toEqual([]);
    expect(blocked.issues).toMatchObject([{ key: 'TKT-1', days: 5 }]);
  });

  it('takes nothing from the changes of an issue after the completion', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Не закрыта');
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', w.noonOf('2027-01-11'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await w.block('TKT-1', w.noonOf('2027-01-20'));

    const res = await w
      .request(w.anna.cookie)
      .set('X-Takt-Now', w.noonOf('2027-02-01'))
      .expect(200);
    const { stalled, blocked } = sprintReplayResponseSchema.parse(res.body);

    expect(stalled.issues).toMatchObject([{ key: 'TKT-1', aging: { days: 4 } }]);
    expect(blocked.issues).toEqual([]);
  });

  it('takes the day of an event in the time zone of the organization', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Около полуночи');
    await w.start(sprintId);
    // 00:30 of 6 January in Moscow.
    await w.block('TKT-1', '2027-01-05T21:30:00Z');
    await w.unblock('TKT-1', w.noonOf('2027-01-06'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { blocked } = await w.replay();

    expect(blocked.issues).toMatchObject([{ days: 1 }]);
  });

  it('counts by the working days that the organization has when the replay is read', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Через выходные');
    await w.start(sprintId);
    await w.block('TKT-1', w.noonOf('2027-01-08'));
    await w.unblock('TKT-1', w.noonOf('2027-01-11'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await expect(w.replay()).resolves.toMatchObject({ blocked: { issues: [{ days: 2 }] } });

    // Monday to Saturday.
    await kit.prisma.organization.update({ where: { id: w.org.id }, data: { workingDays: 63 } });

    await expect(w.replay()).resolves.toMatchObject({ blocked: { issues: [{ days: 3 }] } });
  });

  it('names one issue in both lists', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'В двух списках');
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', START);
    await w.block('TKT-1', w.noonOf('2027-01-11'));
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { stalled, blocked } = await w.replay();

    expect(stalled.issues).toMatchObject([{ key: 'TKT-1' }]);
    expect(blocked.issues).toMatchObject([{ key: 'TKT-1', days: 5 }]);
  });

  it('names a deleted issue with its title, the mark and the stall up to its deletion', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Удалённая');
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', START);
    await w.change('delete', 'TKT-1', '', w.noonOf('2027-01-11')).expect(204);
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);

    const { stalled } = await w.replay();

    expect(stalled.issues).toEqual([
      { key: 'TKT-1', title: 'Удалённая', deleted: true, aging: { days: 5, level: 'high' } },
    ]);
  });

  it('names an issue by the title that it has when the replay is read', async () => {
    const w = await world();
    const sprintId = await plannedWith(w, 'Старое название');
    await w.start(sprintId);
    await w.move('TKT-1', 'in_progress', START);
    await w.completeSprint(sprintId, FRIDAY_AFTERNOON);
    await w
      .change('patch', 'TKT-1', '', w.noonOf('2027-01-18'))
      .send({ title: 'Вход по паролю' })
      .expect(200);

    const { stalled } = await w.replay();

    expect(stalled.issues).toMatchObject([{ key: 'TKT-1', title: 'Вход по паролю' }]);
  });
});
