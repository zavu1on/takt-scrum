import type { INestApplication } from '@nestjs/common';
import {
  notificationsResponseSchema,
  sprintPulseResponseSchema,
  type NotificationsResponse,
} from '@takt/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { expectNoDeadlock, holdUntilBlocking, settle } from '../../../../test/lock-order.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { ServerClock } from '../../../clock/server-clock.js';
import { JobScheduler } from '../../../jobs/job-scheduler.js';
import type { ManualJobScheduler } from '../../../jobs/testing/manual-job-scheduler.js';
import { PulseRecalculationQueue } from '../../pulse/application/ports/pulse-recalculation-queue.js';
import { PulseSprints } from '../../pulse/application/ports/pulse-sprints.js';
import { SprintPulseMeter } from '../../pulse/application/sprint-pulse-meter.js';
import { RecalculateSprintPulseUseCase } from '../../pulse/application/use-cases/recalculate-sprint-pulse.use-case.js';
import type { RecordingPulseRecalculationQueue } from '../../pulse/testing/recording-pulse-recalculation-queue.js';
import { NotificationRepository } from '../application/ports/notification.repository.js';

/*
 * The job of the snapshots reads the sprints of the whole database that the test files share, and
 * its own file runs it in 2038. These sprints are later, so for that job they have not started yet
 * and it cannot move them into the arrhythmia zone. A test counts only the rows of its own sprint.
 */
// 2049-01-04 is the Monday on which the sprint starts and 2049-01-11 is the next Monday. "Acme"
// lives in Europe/Moscow (UTC+3).
const START = '2049-01-04T07:00:00Z';
const FRIDAY = '2049-01-08T07:00:00Z';
const MONDAY = '2049-01-11T07:00:00Z';
const MONDAY_ISO = new Date(MONDAY).toISOString();
const TUESDAY = '2049-01-12T07:00:00Z';
const WEDNESDAY = '2049-01-13T07:00:00Z';
// 18:00 in Moscow.
const WEDNESDAY_1800 = '2049-01-13T15:00:00Z';
const PERIOD = { startDate: '2049-01-04', endDate: '2049-01-17' };

describe('notifications of the arrhythmia of a sprint (integration)', () => {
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

  const userIdOf = async (email: string) =>
    (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;

  /** A person of the organization of Anna, who is added to it here. */
  const aMember = async (organizationId: string, name: string, role: 'admin' | 'member') => {
    const account = await kit.signUp({ name });
    await kit.addMember(organizationId, account.email, role);
    return {
      ...account,
      userId: await userIdOf(account.email),
      membershipId: await kit.membershipIdOf(organizationId, account.email),
    };
  };

  /** @returns the notifications of the person, the newest first */
  const listOf = async (orgUrl: string, person: { cookie: string[] }) => {
    const res = await kit.send('get', `${orgUrl}/notifications`, person.cookie).expect(200);
    return notificationsResponseSchema.parse(res.body) satisfies NotificationsResponse;
  };

  /** "Acme" with Anna, its Owner. */
  const anAcme = async () => {
    const account = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(account.cookie);
    const anna = {
      ...account,
      userId: await userIdOf(account.email),
      membershipId: await kit.membershipIdOf(org.id, account.email),
    };
    return { org, orgUrl: `/api/organizations/${org.id}`, anna };
  };

  type Acme = Awaited<ReturnType<typeof anAcme>>;
  type Person = Acme['anna'];

  /**
   * "Спринт 1" of a new project of Anna, its Lead. `<KEY>-1` of 5 SP is in To Do and `<KEY>-2` of
   * 5 SP is in progress with `assignee` since Friday. So on the second Monday the Pulse is 59, and
   * a blocker of `<KEY>-2` makes it 35. Nobody has read the Pulse yet.
   */
  const aSprint = async (
    acme: Acme,
    { key = 'TKT', team = [] as [Person, string, string | null][], assignee = acme.anna } = {},
  ) => {
    const { orgUrl, anna } = acme;
    const project = `${orgUrl}/projects/${key}`;
    const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, at = START) =>
      kit.send(method, url, anna.cookie).set('X-Takt-Now', at);

    const created = await send('post', `${orgUrl}/projects`).send({ name: key, key }).expect(201);
    for (const [person, role, scrumRole] of team) {
      await send('post', `${project}/members`)
        .send({ membershipId: person.membershipId, role, scrumRole })
        .expect(201);
    }
    const sprint = await send('post', `${project}/sprints`)
      .send({ name: 'Спринт 1', ...PERIOD })
      .expect(201);
    const sprintId = sprint.body.id as string;
    const createIssue = async () => {
      const res = await send('post', `${project}/issues`)
        .send({ type: 'task', title: 'Настроить CI', storyPoints: 5 })
        .expect(201);
      const issue = res.body as { id: string; key: string };
      await send('put', `${project}/issues/${issue.id}/backlog-position`)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      return issue;
    };
    const todo = await createIssue();
    const open = await createIssue();
    await send('post', `${project}/sprints/${sprintId}/start`)
      .send({ goal: 'Цель', ...PERIOD })
      .expect(200);
    await send('patch', `${project}/issues/${open.key}`, FRIDAY)
      .send({ status: 'in_progress', assigneeId: assignee.userId })
      .expect(200);

    const read = async (at = MONDAY, reader: Person = anna) => {
      const res = await kit
        .send('get', `${project}/sprints/${sprintId}/pulse`, reader.cookie)
        .set('X-Takt-Now', at)
        .expect(200);
      return sprintPulseResponseSchema.parse(res.body).score;
    };
    const block = (at = MONDAY, actor: Person = assignee) =>
      kit
        .send('put', `${project}/issues/${open.key}/blocker`, actor.cookie)
        .set('X-Takt-Now', at)
        .send({ reason: 'Жду доступ', blockingIssueId: null })
        .expect(200);
    const unblock = (at = MONDAY, actor: Person = assignee) =>
      kit
        .send('delete', `${project}/issues/${open.key}/blocker`, actor.cookie)
        .set('X-Takt-Now', at)
        .expect(200);
    /** The rows of the arrhythmia of this sprint, oldest first. */
    const rows = () =>
      kit.prisma.notification.findMany({
        where: { entityId: sprintId, type: 'sprint_arrhythmia' },
        orderBy: { id: 'asc' },
      });
    /** Who was told about this sprint, and for which day; oldest first. */
    const told = async () =>
      (await rows()).map(({ userId, day }) => [userId, day!.toISOString().slice(0, 10)]);

    return {
      projectId: created.body.id as string,
      project,
      sprintId,
      todo,
      open,
      read,
      block,
      unblock,
      rows,
      told,
    };
  };

  /** Anna the Lead, Vera the Scrum Master and Boris a Developer, with the saved Pulse of 59. */
  const aTeam = async () => {
    const acme = await anAcme();
    const vera = await aMember(acme.org.id, 'Вера', 'member');
    const boris = await aMember(acme.org.id, 'Борис', 'member');
    const sprint = await aSprint(acme, {
      team: [
        [vera, 'member', 'scrum_master'],
        [boris, 'member', 'developer'],
      ],
      assignee: boris,
    });
    expect(await sprint.read()).toBe(59);
    queue.take(sprint.sprintId);
    return { ...acme, vera, boris, ...sprint };
  };

  describe('when the Pulse moves into the zone', () => {
    it('stores a notification of the Lead, who blocked the issue herself, and of the Scrum Master', async () => {
      const w = await aTeam();

      await w.block(MONDAY, w.anna);
      expect(await w.read()).toBe(35);

      const expected = (userId: string) =>
        expect.objectContaining({
          organizationId: w.org.id,
          projectId: w.projectId,
          userId,
          actorId: null,
          type: 'sprint_arrhythmia',
          entityType: 'sprint',
          entityId: w.sprintId,
          commentId: null,
          day: new Date('2049-01-11'),
          payload: { score: 35 },
          readAt: null,
          createdAt: new Date(MONDAY),
        });
      const rows = await w.rows();
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(
        expect.arrayContaining([expected(w.anna.userId), expected(w.vera.userId)]),
      );
    });
  });

  describe('with every way of calculation', () => {
    /** Runs the waiting jobs of the sprint, as the worker does. @returns them */
    const runJobs = async (sprintId: string) => {
      const jobs = queue.take(sprintId);
      for (const job of jobs) await app.get(RecalculateSprintPulseUseCase).execute(job);
      return jobs;
    };

    const savedScore = async (sprintId: string) =>
      (await kit.prisma.sprintPulse.findUniqueOrThrow({ where: { sprintId } })).score;

    /** The members who were told and the day, without an order. */
    const toldSet = async (w: { told: () => Promise<string[][]> }) =>
      (await w.told()).map(([to, day]) => `${to} ${day}`).sort();

    const bothOn = (day: string, w: { anna: { userId: string }; vera: { userId: string } }) =>
      [`${w.anna.userId} ${day}`, `${w.vera.userId} ${day}`].sort();

    it('tells the members in the background, without a read of any page', async () => {
      const w = await aTeam();
      await w.block();

      await runJobs(w.sprintId);

      expect(await savedScore(w.sprintId)).toBe(35);
      expect(await toldSet(w)).toEqual(bothOn('2049-01-11', w));
    });

    it('tells the members when a Viewer opens the sprint page, and not the Viewer', async () => {
      const acme = await anAcme();
      const gleb = await aMember(acme.org.id, 'Глеб', 'member');
      const sprint = await aSprint(acme, { team: [[gleb, 'viewer', null]] });
      expect(await sprint.read()).toBe(59);
      await sprint.block();

      expect(await sprint.read(MONDAY, gleb)).toBe(35);

      expect((await sprint.told()).map(([to]) => to)).toEqual([acme.anna.userId]);
    });

    it('tells the members when the home page is read first on a day without events', async () => {
      const w = await aTeam();
      expect(await w.read(TUESDAY)).toBe(59);

      // `TKT-2` has now stood still for more than 2 working days.
      const res = await kit
        .send('get', `${w.orgUrl}/active-sprints`, w.boris.cookie)
        .set('X-Takt-Now', WEDNESDAY)
        .expect(200);

      expect(res.body.sprints).toMatchObject([{ pulse: { score: 35 } }]);
      expect(await toldSet(w)).toEqual(bothOn('2049-01-13', w));
    });

    it('tells the members with the daily snapshot of a day on which nobody opens the Pulse', async () => {
      const w = await aTeam();
      expect(await w.read(TUESDAY)).toBe(59);
      expect(await w.rows()).toEqual([]);
      // The job reads the sprints of the whole shared database; this run takes only this one.
      const sprints = app.get(PulseSprints);
      const listActive = sprints.listActive.bind(sprints);
      vi.spyOn(sprints, 'listActive').mockImplementation(async () =>
        (await listActive()).filter(({ id }) => id === w.sprintId),
      );

      await app
        .get(ServerClock)
        .runAt(new Date(WEDNESDAY_1800), () =>
          (app.get(JobScheduler) as ManualJobScheduler).run('pulse-snapshots'),
        );

      const snapshots = await kit.prisma.pulseSnapshot.findMany({
        where: { sprintId: w.sprintId },
      });
      expect(snapshots.map(({ score }) => score)).toEqual([35]);
      expect(await toldSet(w)).toEqual(bothOn('2049-01-13', w));
    });

    it('tells the members with the first Pulse of a sprint', async () => {
      const acme = await anAcme();
      const sprint = await aSprint(acme);
      await sprint.block();

      expect(await sprint.read()).toBe(35);

      expect(await sprint.told()).toEqual([[acme.anna.userId, '2049-01-11']]);
    });

    it('tells nobody anew while the sprint stays in the zone on the next day', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();

      expect(await w.read(TUESDAY)).toBe(35);

      expect(await toldSet(w)).toEqual(bothOn('2049-01-11', w));
    });

    it('tells nobody on a read of a Pulse that is still fresh', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();
      // Without the rows the daily key cannot hide a second notification.
      await kit.prisma.notification.deleteMany({ where: { entityId: w.sprintId } });

      expect(await w.read(MONDAY, w.anna)).toBe(35);
      expect(await w.read(MONDAY, w.boris)).toBe(35);

      expect(await w.rows()).toEqual([]);
    });

    it('tells nobody when the sprint is completed before the recalculation', async () => {
      const w = await aTeam();
      await w.block();
      await kit
        .send('post', `${w.project}/sprints/${w.sprintId}/complete`, w.anna.cookie)
        .set('X-Takt-Now', '2049-01-11T07:00:10Z')
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

      const jobs = await runJobs(w.sprintId);

      expect(jobs.length).toBeGreaterThan(0);
      expect(await savedScore(w.sprintId)).toBe(59);
      expect(await w.rows()).toEqual([]);
    });
  });

  describe('in the list of notifications', () => {
    const aboutSprint = {
      type: 'sprint_arrhythmia',
      sprint: { projectKey: 'TKT', number: 1, name: 'Спринт 1' },
      score: 35,
    };

    it('comes with the sprint and the score of the transition, without an author and an issue', async () => {
      const w = await aTeam();
      await kit
        .send('patch', `${w.project}/issues/${w.todo.key}`, w.boris.cookie)
        .set('X-Takt-Now', MONDAY)
        .send({ assigneeId: w.anna.userId })
        .expect(200);
      await w.block();
      expect(await w.read()).toBe(35);
      await w.unblock();
      expect(await w.read()).toBe(59);

      const res = await kit.send('get', `${w.orgUrl}/notifications`, w.anna.cookie).expect(200);

      expect(res.body).toEqual({
        notifications: [
          { ...aboutSprint, id: expect.any(String), createdAt: MONDAY_ISO, readAt: null },
          expect.objectContaining({
            type: 'issue_assigned',
            actor: { userId: w.boris.userId, name: 'Борис', avatarUrl: null },
            issue: { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' },
          }),
        ],
        unreadCount: 2,
      });
    });

    it('is counted and marked as read, one by one or all at once', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();
      const [ofAnna] = (await listOf(w.orgUrl, w.anna)).notifications;
      const [ofVera] = (await listOf(w.orgUrl, w.vera)).notifications;

      await kit
        .send('put', `${w.orgUrl}/notifications/${ofAnna!.id}/read`, w.anna.cookie)
        .expect(204);
      await kit
        .send('post', `${w.orgUrl}/notifications/read-all`, w.vera.cookie)
        .send({ through: ofVera!.id })
        .expect(204);

      for (const person of [w.anna, w.vera]) {
        const list = await listOf(w.orgUrl, person);
        expect(list.unreadCount).toBe(0);
        expect(list.notifications).toEqual([
          expect.objectContaining({ ...aboutSprint, readAt: expect.any(String) }),
        ]);
      }
    });

    it('is left out and not counted when its project is archived', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();
      expect((await listOf(w.orgUrl, w.anna)).unreadCount).toBe(1);

      await kit.prisma.project.update({
        where: { id: w.projectId },
        data: { archivedAt: new Date() },
      });

      expect(await listOf(w.orgUrl, w.anna)).toEqual({ notifications: [], unreadCount: 0 });
    });

    it('stays with the same score after the sprint is completed', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();

      await kit
        .send('post', `${w.project}/sprints/${w.sprintId}/complete`, w.anna.cookie)
        .set('X-Takt-Now', MONDAY)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

      expect((await listOf(w.orgUrl, w.anna)).notifications).toEqual([
        expect.objectContaining(aboutSprint),
      ]);
    });
  });

  describe('at most once a day for a sprint and a person', () => {
    it('adds nothing when the sprint returns to the zone on the same day, and keeps the reading', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();
      const [first] = (await listOf(w.orgUrl, w.anna)).notifications;
      await kit
        .send('put', `${w.orgUrl}/notifications/${first!.id}/read`, w.anna.cookie)
        .expect(204);
      await w.unblock();
      expect(await w.read()).toBe(59);

      await w.block();
      expect(await w.read()).toBe(35);

      const list = await listOf(w.orgUrl, w.anna);
      expect(list.notifications).toEqual([
        expect.objectContaining({ id: first!.id, readAt: expect.any(String) }),
      ]);
      expect(list.unreadCount).toBe(0);
    });

    it('adds a second one when the sprint returns to the zone on the next day', async () => {
      const w = await aTeam();
      await w.block();
      await w.read();
      await w.unblock();
      expect(await w.read()).toBe(59);

      await w.block(TUESDAY);
      expect(await w.read(TUESDAY)).toBe(35);

      expect(await w.told()).toEqual(
        expect.arrayContaining([
          [w.anna.userId, '2049-01-11'],
          [w.anna.userId, '2049-01-12'],
        ]),
      );
      expect((await listOf(w.orgUrl, w.anna)).notifications).toHaveLength(2);
    });

    it('takes the day of the time zone of the organization, not the day of UTC', async () => {
      // 23:30 on 11 January and 00:30 on 12 January in Moscow, both on 11 January in UTC.
      const beforeMidnight = '2049-01-11T20:30:00Z';
      const afterMidnight = '2049-01-11T21:30:00Z';
      const w = await aTeam();
      await w.block(beforeMidnight);
      await w.read(beforeMidnight);
      await w.unblock(beforeMidnight);
      expect(await w.read(beforeMidnight)).toBe(59);

      await w.block(afterMidnight);
      expect(await w.read(afterMidnight)).toBe(35);

      const days = (await w.told()).filter(([to]) => to === w.anna.userId).map(([, day]) => day);
      expect(days).toEqual(['2049-01-11', '2049-01-12']);
    });

    it('gives one for each of two sprints of the same day', async () => {
      const acme = await anAcme();
      const tkt = await aSprint(acme);
      const web = await aSprint(acme, { key: 'WEB' });
      for (const sprint of [tkt, web]) {
        await sprint.read();
        await sprint.block();
        expect(await sprint.read()).toBe(35);
      }

      const { notifications } = await listOf(acme.orgUrl, acme.anna);

      expect(
        notifications.map((item) => item.type === 'sprint_arrhythmia' && item.sprint.projectKey),
      ).toEqual(['WEB', 'TKT']);
    });

    /**
     * The three ways of calculation that can meet: the job, a read of the sprint page and a read
     * of the home page.
     */
    const calculations = async (w: Awaited<ReturnType<typeof aTeam>>) => {
      const [job] = queue.take(w.sprintId);
      return {
        job: () => app.get(RecalculateSprintPulseUseCase).execute(job!),
        page: () => w.read(),
        home: async () => {
          const res = await kit
            .send('get', `${w.orgUrl}/active-sprints`, w.vera.cookie)
            .set('X-Takt-Now', MONDAY)
            .expect(200);
          expect(res.body.sprints).toMatchObject([{ pulse: { score: 35 } }]);
        },
      };
    };

    it('gives one when the job and both pages calculate the Pulse at the same time', async () => {
      const w = await aTeam();
      await w.block();
      const { job, page, home } = await calculations(w);
      // No calculation saves before all three have measured, so each of them has found the saved
      // Pulse of 59 stale and saves a Pulse of its own.
      const meter = app.get(SprintPulseMeter);
      const measure = meter.measure.bind(meter);
      let measured = 0;
      let release!: () => void;
      const allMeasured = new Promise<void>((resolve) => (release = resolve));
      vi.spyOn(meter, 'measure').mockImplementation(async (measurement) => {
        const result = await measure(measurement);
        measured += 1;
        if (measured === 3) release();
        await allMeasured;
        return result;
      });

      await Promise.all([job(), page(), home()]);

      expect(measured).toBe(3);
      expect((await w.told()).map(([to]) => to).sort()).toEqual(
        [w.anna.userId, w.vera.userId].sort(),
      );
    });

    it('gives one when several calculations see the first Pulse of the sprint', async () => {
      const w = await aTeam();
      await w.block();
      const { job, page, home } = await calculations(w);
      // Without a row there is nothing to lock, so another calculation also finds no earlier score.
      await kit.prisma.sprintPulse.delete({ where: { sprintId: w.sprintId } });
      const repository = app.get(NotificationRepository);
      // Holds the job after its insert, before its commit, until another one waits for it.
      const hold = holdUntilBlocking(kit.prisma, repository, 'add');
      const add = vi.mocked(repository.add);

      const first = job();
      await hold.reached;
      await Promise.all([first, page(), home()]);

      expect(hold.blockedOther).toBe(true);
      // More than one calculation has told the members; the daily key has dropped the repeats.
      expect(add.mock.calls.length).toBeGreaterThan(1);
      expect((await w.told()).map(([to]) => to).sort()).toEqual(
        [w.anna.userId, w.vera.userId].sort(),
      );
    });
  });

  describe('who is told', () => {
    it('lists it for the Lead and the Scrum Masters, also a Viewer, and for nobody else', async () => {
      const acme = await anAcme();
      const [lena, vera, boris, dina, gleb, ada] = await Promise.all([
        aMember(acme.org.id, 'Лена', 'member'),
        aMember(acme.org.id, 'Вера', 'member'),
        aMember(acme.org.id, 'Борис', 'member'),
        aMember(acme.org.id, 'Дина', 'member'),
        aMember(acme.org.id, 'Глеб', 'member'),
        aMember(acme.org.id, 'Ада', 'admin'),
      ]);
      const sprint = await aSprint(acme, {
        team: [
          [lena, 'lead', null],
          [vera, 'member', 'scrum_master'],
          [boris, 'member', 'developer'],
          [dina, 'viewer', 'scrum_master'],
          [gleb, 'viewer', null],
          [ada, 'member', null],
        ],
        assignee: boris,
      });
      // Anna stays the Owner of the organization, outside the project.
      await kit
        .send('delete', `${sprint.project}/members/${acme.anna.membershipId}`, lena.cookie)
        .expect(204);
      await sprint.read(MONDAY, lena);
      await sprint.block();

      expect(await sprint.read(MONDAY, gleb)).toBe(35);

      const people = { anna: acme.anna, lena, vera, boris, dina, gleb, ada };
      const counts = await Promise.all(
        Object.entries(people).map(async ([name, person]) => [
          name,
          (await listOf(acme.orgUrl, person)).notifications.filter(
            (item) => item.type === 'sprint_arrhythmia',
          ).length,
        ]),
      );
      expect(Object.fromEntries(counts)).toEqual({
        anna: 0,
        lena: 1,
        vera: 1,
        boris: 0,
        dina: 1,
        gleb: 0,
        ada: 0,
      });
    });

    it('is nobody in a project whose only Lead has left the organization, and the Pulse is saved', async () => {
      const acme = await anAcme();
      const lena = await aMember(acme.org.id, 'Лена', 'member');
      const sprint = await aSprint(acme, { team: [[lena, 'lead', null]] });
      await kit
        .send('delete', `${sprint.project}/members/${acme.anna.membershipId}`, lena.cookie)
        .expect(204);
      await sprint.read();
      await kit
        .send('delete', `${acme.orgUrl}/members/${lena.membershipId}`, acme.anna.cookie)
        .expect(204);
      await sprint.block();

      expect(await sprint.read()).toBe(35);

      expect(await sprint.rows()).toEqual([]);
      const saved = await kit.prisma.sprintPulse.findUniqueOrThrow({
        where: { sprintId: sprint.sprintId },
      });
      expect(saved.score).toBe(35);
    });
  });

  describe('saved together with the Pulse', () => {
    it('keeps the earlier Pulse when the notifications fail, and tells on the next calculation', async () => {
      const w = await aTeam();
      await w.block();
      const [job] = queue.take(w.sprintId);
      const recalculate = () => app.get(RecalculateSprintPulseUseCase).execute(job!);
      const savedScore = async () =>
        (await kit.prisma.sprintPulse.findUniqueOrThrow({ where: { sprintId: w.sprintId } })).score;
      vi.spyOn(app.get(NotificationRepository), 'add').mockRejectedValueOnce(
        new Error('The notifications cannot be written'),
      );

      await expect(recalculate()).rejects.toThrow('cannot be written');
      expect(await savedScore()).toBe(59);
      expect(await w.rows()).toEqual([]);

      await recalculate();
      expect(await savedScore()).toBe(35);
      expect((await w.told()).filter(([to]) => to === w.anna.userId)).toHaveLength(1);
    });
  });

  describe('when a recipient is removed from the organization at the same time', () => {
    /** The transaction of the transition and that of the removal of Vera, the Scrum Master. */
    const aTransitionAndARemoval = async () => {
      const w = await aTeam();
      await w.block();
      const [job] = queue.take(w.sprintId);
      return {
        ...w,
        transition: () => app.get(RecalculateSprintPulseUseCase).execute(job!),
        removal: async () => {
          await kit
            .send('delete', `${w.orgUrl}/members/${w.vera.membershipId}`, w.anna.cookie)
            .expect(204);
        },
      };
    };

    it('leaves no notification for them when the transition comes first', async () => {
      const w = await aTransitionAndARemoval();
      const repository = app.get(NotificationRepository);
      // Holds the transition after it has written the notifications, before its commit.
      const hold = holdUntilBlocking(kit.prisma, repository, 'add');
      const add = vi.mocked(repository.add);

      const transition = w.transition();
      await hold.reached;
      const errors = await settle(transition, w.removal());

      expectNoDeadlock(errors);
      expect(errors).toEqual([null, null]);
      expect(hold.blockedOther).toBe(true);
      expect(add.mock.calls[0]![0].map(({ userId }) => userId)).toContain(w.vera.userId);
      expect((await w.told()).map(([to]) => to)).toEqual([w.anna.userId]);
    });

    it('leaves no notification for them when the removal comes first', async () => {
      const w = await aTransitionAndARemoval();
      // Holds the removal after it has locked the projects and removed the old notifications.
      const hold = holdUntilBlocking(kit.prisma, app.get(NotificationRepository), 'remove');

      const removal = w.removal();
      await hold.reached;
      const errors = await settle(removal, w.transition());

      expectNoDeadlock(errors);
      expect(errors).toEqual([null, null]);
      expect(hold.blockedOther).toBe(true);
      expect((await w.told()).map(([to]) => to)).toEqual([w.anna.userId]);
    });
  });
});
