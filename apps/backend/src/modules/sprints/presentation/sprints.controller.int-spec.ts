import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  sprintDefaultsResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
  sprintSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PASSWORD } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { newId } from '../../../shared/domain/id.js';
import { anIssueRow } from '../../issues/testing/issue-row.js';
import { PulseSprintReadings } from '../../pulse/infrastructure/pulse-sprint-readings.js';

const errorOf = (body: unknown) => apiErrorSchema.parse(body);

describe('sprints (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with the Owner Anna, who created `TKT` and is its Lead. */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    const base = (key = 'TKT', orgId = org.id) =>
      `/api/organizations/${orgId}/projects/${key}/sprints`;
    const create = (cookie: string[], body: object, key = 'TKT') =>
      kit.send('post', base(key), cookie).send(body);
    const defaults = (cookie: string[], key = 'TKT') =>
      kit.send('get', `${base(key)}/defaults`, cookie);
    const [boris, vera, gleb] = await Promise.all([
      kit.signUp({ name: 'Борис' }),
      kit.signUp({ name: 'Вера' }),
      kit.signUp({ name: 'Глеб' }),
    ]);
    for (const user of [boris, vera, gleb]) {
      await kit.addMember(org.id, user.email, 'member');
    }
    await kit.prisma.membership.updateMany({
      where: { id: await kit.membershipIdOf(org.id, boris.email) },
      data: { role: 'owner' },
    });
    const addToProject = async (
      email: string,
      scrumRole: 'scrum_master' | 'product_owner' | 'developer',
    ) =>
      kit
        .send('post', `/api/organizations/${org.id}/projects/TKT/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, email), role: 'member', scrumRole })
        .expect(201);
    return { org, anna, boris, vera, gleb, create, defaults, addToProject, base };
  };

  const sprintCount = (organizationId: string) =>
    kit.prisma.sprint.count({ where: { organizationId } });

  const sprint = (name: string, startDate: string, endDate: string) => ({
    name,
    startDate,
    endDate,
  });

  const planned = async (w: Awaited<ReturnType<typeof world>>, name = 'Спринт 1', key = 'TKT') => {
    const res = await w
      .create(w.anna.cookie, sprint(name, '2027-01-04', '2027-01-17'), key)
      .expect(201);
    return res.body.id as string;
  };

  /** Creates an issue through the API and moves it into the sprint through the API. */
  const addIssue = async (
    w: Awaited<ReturnType<typeof world>>,
    sprintId: string,
    title: string,
    storyPoints?: number,
    key = 'TKT',
  ) => {
    const created = await kit
      .send('post', `/api/organizations/${w.org.id}/projects/${key}/issues`, w.anna.cookie)
      .send({ type: 'task', title, ...(storyPoints === undefined ? {} : { storyPoints }) })
      .expect(201);
    await kit
      .send(
        'put',
        `/api/organizations/${w.org.id}/projects/${key}/issues/${created.body.id}/backlog-position`,
        w.anna.cookie,
      )
      .send({ sprintId, afterIssueId: null })
      .expect(204);
    return created.body as { id: string; number: number };
  };

  describe('POST /sprints', () => {
    it('creates the first sprint with number 1 in the planned status', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(201);

      expect(sprintSchema.parse(res.body)).toMatchObject({
        number: 1,
        name: 'Спринт 1',
        status: 'planned',
        goal: null,
        committedPoints: null,
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
    });

    it('gives the second sprint number 2', async () => {
      const w = await world();
      await w.create(w.anna.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17')).expect(201);

      const res = await w
        .create(w.anna.cookie, sprint('Релиз', '2027-01-18', '2027-01-31'))
        .expect(201);

      expect(res.body).toMatchObject({ number: 2, name: 'Релиз' });
    });

    it('gives different numbers to two concurrent requests', async () => {
      const w = await world();

      const [first, second] = await Promise.all([
        w.create(w.anna.cookie, sprint('A', '2027-01-04', '2027-01-17')),
        w.create(w.anna.cookie, sprint('B', '2027-01-04', '2027-01-17')),
      ]);

      expect([first.body.number, second.body.number].toSorted()).toEqual([1, 2]);
    });

    it('answers 400 when the end is before the start and saves nothing', async () => {
      const w = await world();

      await w.create(w.anna.cookie, sprint('Спринт 1', '2027-01-17', '2027-01-04')).expect(400);

      expect(await sprintCount(w.org.id)).toBe(0);
    });

    it('creates a sprint of one day', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, sprint('Ночь', '2027-01-04', '2027-01-04'))
        .expect(201);

      expect(res.body).toMatchObject({ startDate: '2027-01-04', endDate: '2027-01-04' });
    });

    it('answers 400 for a name of spaces and saves nothing', async () => {
      const w = await world();

      await w.create(w.anna.cookie, sprint('   ', '2027-01-04', '2027-01-17')).expect(400);

      expect(await sprintCount(w.org.id)).toBe(0);
    });

    it('creates a sprint in the past that overlaps another sprint', async () => {
      const w = await world();
      await w.create(w.anna.cookie, sprint('Спринт 1', '2020-01-04', '2020-01-17')).expect(201);

      await w.create(w.anna.cookie, sprint('Спринт 2', '2020-01-01', '2020-01-10')).expect(201);

      expect(await sprintCount(w.org.id)).toBe(2);
    });
  });

  describe('GET /sprints/defaults', () => {
    // Already 4 January in Moscow, the timezone of the organization, but still 3 January in UTC.
    const NOW = '2027-01-03T21:30:00Z';
    const defaultsNow = (w: Awaited<ReturnType<typeof world>>) =>
      w.defaults(w.anna.cookie).set('X-Takt-Now', NOW);

    it('proposes number 1, today and today plus 13 days for a project without sprints', async () => {
      const w = await world();

      const res = await defaultsNow(w).expect(200);

      expect(sprintDefaultsResponseSchema.parse(res.body)).toEqual({
        number: 1,
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
    });

    it('proposes the day after the previous sprint and number 2', async () => {
      const w = await world();
      await w.create(w.anna.cookie, sprint('Спринт 1', '2999-01-04', '2999-01-17')).expect(201);

      const res = await defaultsNow(w).expect(200);

      expect(res.body).toEqual({ number: 2, startDate: '2999-01-18', endDate: '2999-01-31' });
    });

    it('follows the sprint length of the project', async () => {
      const w = await world();
      await kit.prisma.project.updateMany({
        where: { organizationId: w.org.id },
        data: { defaultSprintDays: 7 },
      });

      const res = await defaultsNow(w).expect(200);

      expect(res.body).toMatchObject({
        startDate: '2027-01-04',
        endDate: '2027-01-10',
      });
    });
  });

  describe('permission to manage sprints', () => {
    it.each([['scrum_master'], ['product_owner']] as const)(
      'lets a Member with the scrum role %s create a sprint',
      async (scrumRole) => {
        const w = await world();
        await w.addToProject(w.vera.email, scrumRole);

        const res = await w
          .create(w.vera.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
          .expect(201);

        expect(res.body).toMatchObject({ number: 1, status: 'planned' });
      },
    );

    it('answers 403 FORBIDDEN_PROJECT_ROLE to a Member with the scrum role developer on both routes', async () => {
      const w = await world();
      await w.addToProject(w.vera.email, 'developer');

      const created = await w
        .create(w.vera.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(403);
      const defaults = await w.defaults(w.vera.cookie).expect(403);

      expect(errorOf(created.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(errorOf(defaults.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await sprintCount(w.org.id)).toBe(0);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an organization Member outside the project', async () => {
      const w = await world();

      const res = await w
        .create(w.gleb.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await sprintCount(w.org.id)).toBe(0);
    });

    it('lets an Owner outside the project create a sprint', async () => {
      const w = await world();

      const res = await w
        .create(w.boris.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(201);

      expect(res.body).toMatchObject({ number: 1, status: 'planned' });
    });
  });

  describe('isolation', () => {
    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization and saves nothing', async () => {
      const w = await world();
      const stranger = await kit.signUp({ name: 'Чужой' });

      const res = await w
        .create(stranger.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      expect(await sprintCount(w.org.id)).toBe(0);
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization in the address', async () => {
      const w = await world();
      const bob = await kit.signUp({ name: 'Боб' });
      const beta = await kit.createOrganization(bob.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      await kit.addMember(beta.id, w.anna.email, 'member');

      const res = await w
        .create(w.anna.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17'), 'BET')
        .expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
      // Only the organizations of this test: other files share the database and also use `BET`.
      expect(await sprintCount(w.org.id)).toBe(0);
      expect(await sprintCount(beta.id)).toBe(0);
    });
  });

  describe('POST /sprints/:sprintId/start', () => {
    const startBody = (overrides: object = {}) => ({
      goal: '  Ship the board  ',
      startDate: '2027-02-01',
      endDate: '2027-02-14',
      ...overrides,
    });

    const startUrl = (w: Awaited<ReturnType<typeof world>>, sprintId: string, key = 'TKT') =>
      `${w.base(key)}/${sprintId}/start`;

    const start = (
      w: Awaited<ReturnType<typeof world>>,
      cookie: string[],
      sprintId: string,
      body: object = startBody(),
      key = 'TKT',
    ) => kit.send('post', startUrl(w, sprintId, key), cookie).send(body);

    const rowOf = (sprintId: string) =>
      kit.prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });

    const stillPlanned = async (sprintId: string) => {
      const row = await rowOf(sprintId);
      expect(row.status).toBe('planned');
      expect(row.goal).toBeNull();
      expect(row.committedPoints).toBeNull();
      expect(await kit.prisma.sprintIssue.count({ where: { sprintId } })).toBe(0);
    };

    it('starts a sprint with a commitment of 8 points and returns it', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);
      await addIssue(w, sprintId, 'B', 3);

      const res = await start(w, w.anna.cookie, sprintId).expect(200);

      expect(sprintSchema.parse(res.body)).toMatchObject({
        id: sprintId,
        status: 'active',
        goal: 'Ship the board',
        committedPoints: 8,
        startDate: '2027-02-01',
        endDate: '2027-02-14',
      });
      const row = await rowOf(sprintId);
      expect(row.startedAt).not.toBeNull();
      expect(await kit.prisma.sprintIssue.count({ where: { sprintId, committed: true } })).toBe(2);
    });

    it('shows the active sprint first in the backlog with its goal and commitment', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await planned(w, 'Спринт 2');
      await addIssue(w, sprintId, 'A', 5);
      await start(w, w.anna.cookie, sprintId).expect(200);

      const res = await kit
        .send('get', `/api/organizations/${w.org.id}/projects/TKT/backlog`, w.anna.cookie)
        .expect(200);

      const { sections } = backlogResponseSchema.parse(res.body);
      const first = sections[0];
      expect(first?.kind === 'sprint' && first.sprint).toMatchObject({
        id: sprintId,
        status: 'active',
        goal: 'Ship the board',
        committedPoints: 5,
      });
      expect(first?.issues).toHaveLength(1);
    });

    it('leaves a commitment out of a deleted issue', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);
      const doomed = await addIssue(w, sprintId, 'B', 3);
      await kit
        .send(
          'delete',
          `/api/organizations/${w.org.id}/projects/TKT/issues/${doomed.id}`,
          w.anna.cookie,
        )
        .expect(204);

      const res = await start(w, w.anna.cookie, sprintId).expect(200);

      expect(res.body.committedPoints).toBe(5);
      expect(await kit.prisma.sprintIssue.count({ where: { sprintId } })).toBe(1);
    });

    it('answers 400 for a goal of spaces, a goal over 500 characters and an end before the start', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);

      await start(w, w.anna.cookie, sprintId, startBody({ goal: '   ' })).expect(400);
      await start(w, w.anna.cookie, sprintId, startBody({ goal: 'x'.repeat(501) })).expect(400);
      await start(
        w,
        w.anna.cookie,
        sprintId,
        startBody({ startDate: '2027-02-14', endDate: '2027-02-01' }),
      ).expect(400);

      await rowOf(sprintId).then((row) => expect(row.status).toBe('planned'));
    });

    it('starts a sprint with dates in the past', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A');

      const res = await start(
        w,
        w.anna.cookie,
        sprintId,
        startBody({ startDate: '2020-01-01', endDate: '2020-01-14' }),
      ).expect(200);

      expect(res.body).toMatchObject({ startDate: '2020-01-01', endDate: '2020-01-14' });
    });

    it('answers 404 SPRINT_NOT_FOUND for an unknown sprint and a malformed id', async () => {
      const w = await world();

      const unknown = await start(w, w.anna.cookie, '0198a1f0-0000-7000-8000-000000000000').expect(
        404,
      );
      const malformed = await start(w, w.anna.cookie, 'not-a-uuid').expect(404);

      expect(errorOf(unknown.body).code).toBe('SPRINT_NOT_FOUND');
      expect(errorOf(malformed.body).code).toBe('SPRINT_NOT_FOUND');
    });

    it('answers 404 SPRINT_NOT_FOUND for a sprint of another project and of another organization', async () => {
      const w = await world();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects`, w.anna.cookie)
        .send({ name: 'WEB', key: 'WEB' })
        .expect(201);
      const webSprint = await planned(w, 'Спринт 1', 'WEB');
      await addIssue(w, webSprint, 'A', 1, 'WEB');
      const other = await world();
      const otherSprint = await planned(other);
      await addIssue(other, otherSprint, 'A', 1);

      const crossProject = await start(w, w.anna.cookie, webSprint).expect(404);
      const crossOrg = await start(w, w.anna.cookie, otherSprint).expect(404);

      expect(errorOf(crossProject.body).code).toBe('SPRINT_NOT_FOUND');
      expect(errorOf(crossOrg.body).code).toBe('SPRINT_NOT_FOUND');
      expect((await rowOf(webSprint)).status).toBe('planned');
      expect((await rowOf(otherSprint)).status).toBe('planned');
    });

    it('answers 409 SPRINT_NOT_PLANNED for a second start and for a completed sprint', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);
      await start(w, w.anna.cookie, sprintId).expect(200);
      const done = await planned(w, 'Спринт 2');
      await kit.prisma.sprint.update({ where: { id: done }, data: { status: 'completed' } });

      const again = await start(w, w.anna.cookie, sprintId, startBody({ goal: 'Other' })).expect(
        409,
      );
      const completed = await start(w, w.anna.cookie, done).expect(409);

      expect(errorOf(again.body).code).toBe('SPRINT_NOT_PLANNED');
      expect(errorOf(completed.body).code).toBe('SPRINT_NOT_PLANNED');
      expect((await rowOf(sprintId)).goal).toBe('Ship the board');
    });

    it('answers 409 ACTIVE_SPRINT_EXISTS while another sprint is active', async () => {
      const w = await world();
      const first = await planned(w);
      const second = await planned(w, 'Спринт 2');
      await addIssue(w, first, 'A', 5);
      await addIssue(w, second, 'B', 3);
      await start(w, w.anna.cookie, first).expect(200);

      const res = await start(w, w.anna.cookie, second).expect(409);

      expect(errorOf(res.body).code).toBe('ACTIVE_SPRINT_EXISTS');
      await rowOf(second).then((row) => expect(row.status).toBe('planned'));
    });

    it('answers 409 SPRINT_HAS_NO_ISSUES for an empty sprint and for a sprint of deleted issues', async () => {
      const w = await world();
      const empty = await planned(w);
      const deleted = await planned(w, 'Спринт 2');
      const doomed = await addIssue(w, deleted, 'A', 5);
      await kit
        .send(
          'delete',
          `/api/organizations/${w.org.id}/projects/TKT/issues/${doomed.id}`,
          w.anna.cookie,
        )
        .expect(204);

      const first = await start(w, w.anna.cookie, empty).expect(409);
      const second = await start(w, w.anna.cookie, deleted).expect(409);

      expect(errorOf(first.body).code).toBe('SPRINT_HAS_NO_ISSUES');
      expect(errorOf(second.body).code).toBe('SPRINT_HAS_NO_ISSUES');
      await stillPlanned(empty);
    });

    it('answers ACTIVE_SPRINT_EXISTS rather than SPRINT_HAS_NO_ISSUES when both apply', async () => {
      const w = await world();
      const first = await planned(w);
      const empty = await planned(w, 'Спринт 2');
      await addIssue(w, first, 'A', 5);
      await start(w, w.anna.cookie, first).expect(200);

      const res = await start(w, w.anna.cookie, empty).expect(409);

      expect(errorOf(res.body).code).toBe('ACTIVE_SPRINT_EXISTS');
    });

    it('lets a Scrum Master and an Owner outside the project start a sprint', async () => {
      const w = await world();
      await w.addToProject(w.vera.email, 'scrum_master');
      const first = await planned(w);
      const second = await planned(w, 'Спринт 2');
      await addIssue(w, first, 'A', 5);
      await addIssue(w, second, 'B', 3);

      const byMaster = await start(w, w.vera.cookie, first).expect(200);
      await kit.prisma.sprint.update({ where: { id: first }, data: { status: 'completed' } });
      const byOwner = await start(w, w.boris.cookie, second).expect(200);

      expect([byMaster.body.status, byOwner.body.status]).toEqual(['active', 'active']);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to a Developer and to a Viewer and starts nothing', async () => {
      const w = await world();
      await w.addToProject(w.vera.email, 'developer');
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({
          membershipId: await kit.membershipIdOf(w.org.id, w.gleb.email),
          role: 'viewer',
        })
        .expect(201);
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);

      const developer = await start(w, w.vera.cookie, sprintId).expect(403);
      const viewer = await start(w, w.gleb.cookie, sprintId).expect(403);

      expect(errorOf(developer.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(errorOf(viewer.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      await rowOf(sprintId).then((row) => expect(row.status).toBe('planned'));
    });

    it('answers 404 ORGANIZATION_NOT_FOUND outside the organization', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);
      const stranger = await kit.signUp({ name: 'Чужой' });

      const res = await start(w, stranger.cookie, sprintId).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      await rowOf(sprintId).then((row) => expect(row.status).toBe('planned'));
    });
  });

  describe('POST /sprints/:sprintId/complete', () => {
    type World = Awaited<ReturnType<typeof world>>;
    // 11 January in Moscow, the timezone of the organization.
    const NOW = '2027-01-11T09:00:00Z';
    const BACKLOG = { openIssuesTo: 'backlog' };
    const NEXT = { openIssuesTo: 'next_sprint', newSprintName: 'Спринт 2' };

    const projectUrl = (w: World, key = 'TKT') => `/api/organizations/${w.org.id}/projects/${key}`;

    const complete = (
      w: World,
      sprintId: string,
      body: object = BACKLOG,
      cookie = w.anna.cookie,
      key = 'TKT',
    ) =>
      kit
        .send('post', `${w.base(key)}/${sprintId}/complete`, cookie)
        .set('X-Takt-Now', NOW)
        .send(body);

    const start = (w: World, sprintId: string, key = 'TKT') =>
      kit.send('post', `${w.base(key)}/${sprintId}/start`, w.anna.cookie).send({
        goal: 'Запустить онбординг',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });

    /** Creates an issue at the end of the backlog, so the numbers follow the ranks. */
    const create = async (w: World, storyPoints?: number, key = 'TKT') => {
      const res = await kit
        .send('post', `${projectUrl(w, key)}/issues`, w.anna.cookie)
        .send({
          type: 'task',
          title: 'Задача',
          ...(storyPoints === undefined ? {} : { storyPoints }),
        })
        .expect(201);
      return res.body.id as string;
    };

    /** Puts issues into a sprint and keeps their ranks. */
    const fill = (sprintId: string, ...issueIds: string[]) =>
      kit.prisma.issue.updateMany({ where: { id: { in: issueIds } }, data: { sprintId } });

    const setStatus = (w: World, issueId: string, status: string) =>
      kit
        .send('patch', `${projectUrl(w)}/issues/${issueId}`, w.anna.cookie)
        .send({ status })
        .expect(200);

    /** An active sprint with `TKT-n` for each entry; the entry is the estimate and the status. */
    const activeSprint = async (w: World, ...issues: [number | undefined, string][]) => {
      const sprintId = await planned(w);
      const ids: string[] = [];
      for (const [points] of issues) ids.push(await create(w, points));
      await fill(sprintId, ...ids);
      await start(w, sprintId).expect(200);
      for (const [index, [, status]] of issues.entries()) {
        await setStatus(w, ids[index]!, status);
      }
      return { sprintId, ids };
    };

    const backlogOf = async (w: World) =>
      backlogResponseSchema.parse(
        (await kit.send('get', `${projectUrl(w)}/backlog`, w.anna.cookie).expect(200)).body,
      );

    /** Keys of the sections of the backlog; a sprint section is named after its sprint. */
    const sectionsOf = async (w: World) =>
      Object.fromEntries(
        (await backlogOf(w)).sections.map((section) => [
          section.kind === 'sprint' ? section.sprint.name : 'backlog',
          section.issues.map((issue) => issue.key),
        ]),
      );

    const sprintRow = (sprintId: string) =>
      kit.prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });

    /** Everything a completion could write. */
    const stored = async (w: World) => {
      const where = { organizationId: w.org.id };
      return {
        sprints: await kit.prisma.sprint.findMany({ where, orderBy: { id: 'asc' } }),
        issues: await kit.prisma.issue.findMany({ where, orderBy: { id: 'asc' } }),
        scope: await kit.prisma.sprintIssue.findMany({
          where,
          orderBy: [{ sprintId: 'asc' }, { issueId: 'asc' }],
        }),
        scopeChanges: await kit.prisma.sprintScopeChange.count({ where }),
        history: await kit.prisma.activityEvent.count({ where }),
      };
    };

    it('completes the sprint, keeps its plan and leaves the board without an active sprint', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done'], [3, 'in_progress']);

      const res = await complete(w, sprintId).expect(200);

      expect(sprintSchema.parse(res.body)).toMatchObject({
        id: sprintId,
        status: 'completed',
        goal: 'Запустить онбординг',
        committedPoints: 8,
        startDate: '2027-01-04',
        // Completed before the end date, which stays.
        endDate: '2027-01-17',
      });
      expect(await sprintRow(sprintId)).toMatchObject({
        completedPoints: 5,
        completedAt: new Date(NOW),
      });
      const board = await kit.send('get', `${projectUrl(w)}/board`, w.anna.cookie).expect(200);
      expect(board.body).toEqual({ sprint: null, issues: [] });
    });

    const finalPulseOf = async (w: World) =>
      sprintOverviewResponseSchema.parse(
        (await kit.send('get', `${w.base()}/1`, w.anna.cookie).expect(200)).body,
      ).finalPulse;

    /** `TKT-1` of 5 SP in `done` and the blocked `TKT-2` of 3 SP in `in_progress`. */
    const blockedSprint = async (w: World) => {
      const sprint = await activeSprint(w, [5, 'done'], [3, 'in_progress']);
      await kit
        .send('put', `${projectUrl(w)}/issues/${sprint.ids[1]}/blocker`, w.anna.cookie)
        .send({ reason: 'Жду доступ', blockingIssueId: null })
        .expect(200);
      return sprint;
    };

    it('keeps the Pulse from before the open issues left the sprint', async () => {
      const w = await world();
      const { sprintId } = await blockedSprint(w);

      await complete(w, sprintId).expect(200);

      expect(await finalPulseOf(w)).toEqual({ score: 76, zone: 'skip' });
    });

    it('keeps 60 for a sprint whose issues have all left it', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [5, 'todo'], [5, 'todo']);
      for (const id of ids) {
        await kit
          .send('put', `${projectUrl(w)}/issues/${id}/backlog-position`, w.anna.cookie)
          .send({ sprintId: null, afterIssueId: null })
          .expect(204);
      }

      await complete(w, sprintId).expect(200);

      expect(await finalPulseOf(w)).toEqual({ score: 60, zone: 'skip' });
    });

    it('keeps the final Pulse when a done issue goes back to work', async () => {
      const w = await world();
      const { sprintId, ids } = await blockedSprint(w);
      await complete(w, sprintId).expect(200);

      await kit
        .send('patch', `${projectUrl(w)}/issues/${ids[0]}`, w.boris.cookie)
        .send({ status: 'in_progress' })
        .expect(200);
      await complete(w, sprintId).expect(409);

      expect(await finalPulseOf(w)).toEqual({ score: 76, zone: 'skip' });
    });

    it('rejects the completion and changes nothing when the Pulse cannot be measured', async () => {
      const w = await world();
      const { sprintId } = await blockedSprint(w);
      const before = await stored(w);
      const source = vi
        .spyOn(app.get(PulseSprintReadings), 'measure')
        .mockRejectedValueOnce(new Error('No Pulse'));

      await complete(w, sprintId, NEXT).expect(500);
      source.mockRestore();

      expect((await sprintRow(sprintId)).status).toBe('active');
      expect(await stored(w)).toEqual(before);
    });

    it('lets the next sprint start after the completion', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done']);
      const second = await planned(w, 'Спринт 2');
      await fill(second, await create(w, 3));
      await complete(w, sprintId).expect(200);

      const res = await start(w, second).expect(200);

      expect(res.body.status).toBe('active');
    });

    it('completes a sprint without issues with 0 points', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [5, 'todo']);
      await kit
        .send('put', `${projectUrl(w)}/issues/${ids[0]}/backlog-position`, w.anna.cookie)
        .send({ sprintId: null, afterIssueId: null })
        .expect(204);

      await complete(w, sprintId).expect(200);

      expect((await sprintRow(sprintId)).completedPoints).toBe(0);
    });

    it('counts the done points into the velocity of the backlog', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done']);

      await complete(w, sprintId).expect(200);

      expect((await backlogOf(w)).velocity).toBe(5);
    });

    it('sets the outcomes and writes neither the scope log nor the issue history', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [5, 'done'], [3, 'in_progress']);
      const before = await stored(w);

      await complete(w, sprintId).expect(200);

      const links = await kit.prisma.sprintIssue.findMany({ where: { sprintId } });
      expect(
        Object.fromEntries(links.map((link) => [link.issueId, [link.outcome, link.removedAt]])),
      ).toEqual({ [ids[0]!]: ['done', null], [ids[1]!]: ['carried_over', null] });
      const after = await stored(w);
      expect(after.scopeChanges).toBe(before.scopeChanges);
      expect(after.history).toBe(before.history);
    });

    it('puts the open issues at the top of the backlog in their order', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [5, 'done'], [3, 'in_progress'], [2, 'todo']);
      await create(w);

      await complete(w, sprintId).expect(200);

      expect(await sectionsOf(w)).toEqual({ backlog: ['TKT-2', 'TKT-3', 'TKT-4'] });
      const rows = await kit.prisma.issue.findMany({
        where: { id: { in: ids } },
        orderBy: { number: 'asc' },
      });
      expect(rows.map((row) => [row.status, row.sprintId])).toEqual([
        ['done', sprintId],
        ['in_progress', null],
        ['todo', null],
      ]);
    });

    it('puts the open issues at the top of the planned sprint and writes no scope history', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done'], [3, 'todo'], [2, 'todo']);
      await create(w);
      const second = await planned(w, 'Спринт 2');
      await fill(second, await create(w));

      await complete(w, sprintId, NEXT).expect(200);

      expect(await sectionsOf(w)).toEqual({
        'Спринт 2': ['TKT-2', 'TKT-3', 'TKT-5'],
        backlog: ['TKT-4'],
      });
      expect((await sprintRow(second)).status).toBe('planned');
      expect(await kit.prisma.sprintIssue.count({ where: { sprintId: second } })).toBe(0);
      expect(await kit.prisma.sprintScopeChange.count({ where: { sprintId: second } })).toBe(0);
      expect(await sprintCount(w.org.id)).toBe(2);
    });

    it('takes the planned sprint with the earliest start date', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [3, 'todo']);
      const plan = async (name: string, startDate: string, endDate: string) =>
        (await w.create(w.anna.cookie, sprint(name, startDate, endDate)).expect(201)).body
          .id as string;
      await plan('Спринт 2', '2027-02-01', '2027-02-14');
      const earliest = await plan('Спринт 3', '2027-01-18', '2027-01-31');

      await complete(w, sprintId, NEXT).expect(200);

      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: ids[0]! } });
      expect(issue.sprintId).toBe(earliest);
    });

    it('creates the next sprint with the default dates when none is planned', async () => {
      const w = await world();
      const { sprintId, ids } = await activeSprint(w, [3, 'todo']);

      await complete(w, sprintId, NEXT).expect(200);

      const created = await kit.prisma.sprint.findFirstOrThrow({
        where: { organizationId: w.org.id, number: 2 },
      });
      expect(created).toMatchObject({
        name: 'Спринт 2',
        status: 'planned',
        startDate: new Date('2027-01-18'),
        endDate: new Date('2027-01-31'),
      });
      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: ids[0]! } });
      expect(issue.sprintId).toBe(created.id);
    });

    it('creates no sprint when every issue is done', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done']);

      await complete(w, sprintId, NEXT).expect(200);

      expect(await sprintCount(w.org.id)).toBe(1);
    });

    it.each([
      ['a name of spaces', { openIssuesTo: 'next_sprint', newSprintName: '   ' }],
      ['an empty body', {}],
      ['an unknown target', { openIssuesTo: 'trash' }],
    ])('answers 400 for %s and changes nothing', async (_name, body) => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [3, 'todo']);
      const before = await stored(w);

      await complete(w, sprintId, body).expect(400);

      expect(await stored(w)).toEqual(before);
    });

    it('answers 409 SPRINT_NOT_ACTIVE for a second completion and changes nothing', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [5, 'done'], [3, 'todo']);
      await complete(w, sprintId).expect(200);
      const before = await stored(w);

      const res = await complete(w, sprintId, NEXT).expect(409);

      expect(errorOf(res.body).code).toBe('SPRINT_NOT_ACTIVE');
      expect(await stored(w)).toEqual(before);
    });

    it('answers 409 SPRINT_NOT_ACTIVE for a planned sprint and changes nothing', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await fill(sprintId, await create(w, 3));
      const before = await stored(w);

      const res = await complete(w, sprintId, NEXT).expect(409);

      expect(errorOf(res.body).code).toBe('SPRINT_NOT_ACTIVE');
      expect(await stored(w)).toEqual(before);
    });

    it('answers 404 SPRINT_NOT_FOUND for an unknown sprint and a sprint of another project', async () => {
      const w = await world();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects`, w.anna.cookie)
        .send({ name: 'Web', key: 'WEB' })
        .expect(201);
      const web = await planned(w, 'Спринт 1', 'WEB');
      await fill(web, await create(w, 3, 'WEB'));
      await start(w, web, 'WEB').expect(200);
      const before = await stored(w);

      for (const sprintId of [newId(), web]) {
        const res = await complete(w, sprintId).expect(404);
        expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
      }
      expect(await stored(w)).toEqual(before);
    });

    it.each([
      ['a Scrum Master', 'vera'],
      ['an Owner outside the project', 'boris'],
    ] as const)('lets %s complete the sprint', async (_name, who) => {
      const w = await world();
      await w.addToProject(w.vera.email, 'scrum_master');
      const { sprintId } = await activeSprint(w, [3, 'todo']);

      const res = await complete(w, sprintId, BACKLOG, w[who].cookie).expect(200);

      expect(res.body.status).toBe('completed');
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to a Developer and to a Viewer and changes nothing', async () => {
      const w = await world();
      await w.addToProject(w.vera.email, 'developer');
      const { sprintId } = await activeSprint(w, [3, 'todo']);
      const before = await stored(w);

      // Gleb is a member of the organization outside the project, so an implicit Viewer.
      for (const cookie of [w.vera.cookie, w.gleb.cookie]) {
        const res = await complete(w, sprintId, BACKLOG, cookie).expect(403);
        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      }
      expect(await stored(w)).toEqual(before);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND outside the organization and changes nothing', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [3, 'todo']);
      const stranger = await kit.signUp({ name: 'Ольга' });
      const before = await stored(w);

      const res = await complete(w, sprintId, BACKLOG, stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      expect(await stored(w)).toEqual(before);
    });

    it('keeps the sprint of another organization of the same Owner active', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      const inBeta = { ...w, org: beta, base: (key = 'BET') => w.base(key, beta.id) };
      const sprintId = (
        await kit
          .send('post', w.base('BET', beta.id), w.anna.cookie)
          .send(sprint('Спринт 1', '2027-01-04', '2027-01-17'))
          .expect(201)
      ).body.id as string;
      await fill(sprintId, await create(inBeta, 3, 'BET'));
      await start(inBeta, sprintId, 'BET').expect(200);

      const atTkt = await complete(w, sprintId).expect(404);
      const atBet = await complete(w, sprintId, BACKLOG, w.anna.cookie, 'BET').expect(404);

      expect(errorOf(atTkt.body).code).toBe('SPRINT_NOT_FOUND');
      expect(errorOf(atBet.body).code).toBe('PROJECT_NOT_FOUND');
      expect((await sprintRow(sprintId)).status).toBe('active');
    });
  });

  describe('GET /sprints/:sprintNumber', () => {
    type World = Awaited<ReturnType<typeof world>>;

    const read = (w: World, number: number | string, cookie = w.anna.cookie, key = 'TKT') =>
      kit.send('get', `${w.base(key)}/${number}`, cookie);

    const overviewOf = async (w: World, number: number) =>
      sprintOverviewResponseSchema.parse((await read(w, number).expect(200)).body);

    const start = (w: World, sprintId: string) =>
      kit.send('post', `${w.base()}/${sprintId}/start`, w.anna.cookie).send({
        goal: 'Запустить онбординг',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });

    const setStatus = (issueId: string, status: 'done' | 'review') =>
      kit.prisma.issue.update({
        where: { id: issueId },
        data: { status, completedAt: status === 'done' ? new Date() : null },
      });

    it('returns the active sprint with its goal, dates, commitment and progress', async () => {
      const w = await world();
      const sprintId = await planned(w);
      const first = await addIssue(w, sprintId, 'Первая', 5);
      const second = await addIssue(w, sprintId, 'Вторая', 3);
      await addIssue(w, sprintId, 'Третья');
      await start(w, sprintId).expect(200);
      await setStatus(first.id, 'done');
      await setStatus(second.id, 'review');

      const body = await overviewOf(w, 1);

      expect(body).toEqual({
        sprint: {
          id: sprintId,
          number: 1,
          name: 'Спринт 1',
          status: 'active',
          goal: 'Запустить онбординг',
          committedPoints: 8,
          startDate: '2027-01-04',
          endDate: '2027-01-17',
        },
        completedPoints: null,
        finalPulse: null,
        progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 1 },
        velocity: null,
        scopeChanges: [],
      });
    });

    const issueUrl = (w: World, issueId: string) =>
      `/api/organizations/${w.org.id}/projects/TKT/issues/${issueId}`;

    const moveTo = (w: World, cookie: string[], issueId: string, sprintId: string | null) =>
      kit
        .send('put', `${issueUrl(w, issueId)}/backlog-position`, cookie)
        .send({ sprintId, afterIssueId: null });

    /** An issue of the project that is not in a sprint. */
    const backlogIssue = async (w: World, title: string, storyPoints: number) => {
      const res = await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/issues`, w.anna.cookie)
        .send({ type: 'task', title, storyPoints })
        .expect(201);
      return res.body as { id: string };
    };

    const completedSprint = async (
      w: World,
      number: number,
      completedPoints: number,
      committedPoints = completedPoints,
    ) => {
      const project = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: w.org.id, key: 'TKT' },
      });
      const id = newId();
      await kit.prisma.sprint.create({
        data: {
          id,
          organizationId: w.org.id,
          projectId: project.id,
          number,
          name: `Спринт ${number}`,
          status: 'completed',
          goal: 'Готово',
          startDate: new Date('2026-12-07'),
          endDate: new Date('2026-12-20'),
          startedAt: new Date('2026-12-07T09:00:00Z'),
          completedAt: new Date(Date.UTC(2026, 11, number)),
          committedPoints,
          completedPoints,
        },
      });
      return { id, projectId: project.id };
    };

    it('returns a planned sprint with zero progress, the velocity and an empty log', async () => {
      const w = await world();
      await planned(w);
      const second = await planned(w, 'Спринт 2');
      await completedSprint(w, 3, 20);
      await completedSprint(w, 4, 21);
      await completedSprint(w, 5, 22);

      const body = await overviewOf(w, 2);

      expect(body).toMatchObject({
        sprint: { id: second, status: 'planned', goal: null, committedPoints: null },
        completedPoints: null,
        finalPulse: null,
        progress: { issues: 0, doneIssues: 0, points: 0, donePoints: 0, unestimatedIssues: 0 },
        velocity: 21,
        scopeChanges: [],
      });
    });

    it('returns a completed sprint with its final Pulse', async () => {
      const w = await world();
      const { id } = await completedSprint(w, 1, 5, 8);
      await kit.prisma.sprint.update({
        where: { id },
        data: { finalPulseScore: 76, finalPulseZone: 'skip' },
      });

      expect((await overviewOf(w, 1)).finalPulse).toEqual({ score: 76, zone: 'skip' });
    });

    it('returns a completed sprint with its commitment and completed points and no progress', async () => {
      const w = await world();
      const { id, projectId } = await completedSprint(w, 1, 5, 8);
      await anIssueRow(kit.prisma, { organizationId: w.org.id, projectId }, 1, {
        sprintId: id,
        storyPoints: 5,
      });

      const body = await overviewOf(w, 1);

      expect(body).toMatchObject({
        sprint: { status: 'completed', committedPoints: 8 },
        completedPoints: 5,
        finalPulse: null,
        progress: null,
      });
    });

    it('does not count a deleted issue and an issue moved to the backlog', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'Первая', 1);
      const deleted = await addIssue(w, sprintId, 'Вторая', 2);
      const moved = await addIssue(w, sprintId, 'Третья', 3);
      await start(w, sprintId).expect(200);
      await kit.send('delete', issueUrl(w, deleted.id), w.anna.cookie).expect(204);
      await moveTo(w, w.anna.cookie, moved.id, null).expect(204);

      const body = await overviewOf(w, 1);

      expect(body.progress).toMatchObject({ issues: 1, points: 1 });
    });

    it('lists additions, estimate changes and removals from the newest with their authors', async () => {
      const w = await world();
      const sprintId = await planned(w);
      const first = await addIssue(w, sprintId, 'Первая', 5);
      const second = await addIssue(w, sprintId, 'Вторая', 3);
      await start(w, sprintId).expect(200);
      const third = await backlogIssue(w, 'Третья', 3);

      await moveTo(w, w.anna.cookie, third.id, sprintId)
        .set('X-Takt-Now', '2027-01-05T10:00:00Z')
        .expect(204);
      await kit
        .send('patch', issueUrl(w, second.id), w.boris.cookie)
        .set('X-Takt-Now', '2027-01-06T10:00:00Z')
        .send({ storyPoints: 5 })
        .expect(200);
      await moveTo(w, w.anna.cookie, first.id, null)
        .set('X-Takt-Now', '2027-01-07T10:00:00Z')
        .expect(204);

      const { scopeChanges } = await overviewOf(w, 1);

      const anna = { name: 'Анна', avatarUrl: null };
      expect(scopeChanges).toMatchObject([
        {
          kind: 'removed',
          issue: { key: 'TKT-1', title: 'Первая', deleted: false },
          pointsBefore: 5,
          pointsAfter: null,
          actor: anna,
          occurredAt: '2027-01-07T10:00:00.000Z',
        },
        {
          kind: 'estimate_changed',
          issue: { key: 'TKT-2', title: 'Вторая', deleted: false },
          pointsBefore: 3,
          pointsAfter: 5,
          actor: { name: 'Борис' },
          occurredAt: '2027-01-06T10:00:00.000Z',
        },
        {
          kind: 'added',
          issue: { key: 'TKT-3', title: 'Третья', deleted: false },
          pointsBefore: null,
          pointsAfter: 3,
          actor: anna,
          occurredAt: '2027-01-05T10:00:00.000Z',
        },
      ]);
    });

    it('names a deleted issue in the log and marks it as deleted', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'Первая', 1);
      const second = await addIssue(w, sprintId, 'Вторая', 2);
      await start(w, sprintId).expect(200);
      await kit.send('delete', issueUrl(w, second.id), w.anna.cookie).expect(204);

      const { scopeChanges } = await overviewOf(w, 1);

      expect(scopeChanges).toMatchObject([
        { kind: 'removed', issue: { key: 'TKT-2', title: 'Вторая', deleted: true } },
      ]);
    });

    it('keeps the entry of an author who deleted the account, without the author', async () => {
      const w = await world();
      // The fixture writes Boris as a second Owner, which the account deletion rejects.
      await kit.prisma.membership.updateMany({
        where: { id: await kit.membershipIdOf(w.org.id, w.boris.email) },
        data: { role: 'member' },
      });
      await w.addToProject(w.boris.email, 'developer');
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'Первая', 1);
      await start(w, sprintId).expect(200);
      const added = await backlogIssue(w, 'Третья', 3);
      await moveTo(w, w.boris.cookie, added.id, sprintId).expect(204);
      await kit.send('delete', '/api/me', w.boris.cookie).send({ password: PASSWORD }).expect(204);

      const { scopeChanges } = await overviewOf(w, 1);

      expect(scopeChanges).toMatchObject([{ kind: 'added', issue: { key: 'TKT-2' }, actor: null }]);
    });

    it('answers 404 SPRINT_NOT_FOUND for a number that only another project has', async () => {
      const w = await world();
      await planned(w);
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects`, w.anna.cookie)
        .send({ name: 'WEB', key: 'WEB' })
        .expect(201);
      await planned(w, 'Спринт 1', 'WEB');
      await planned(w, 'Спринт 2', 'WEB');

      const res = await read(w, 2).expect(404);

      expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
    });

    it.each(['abc', '0', '99999999999'])(
      'answers 404 SPRINT_NOT_FOUND for the number %s',
      async (number) => {
        const w = await world();
        await planned(w);

        const res = await read(w, number).expect(404);

        expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
      },
    );

    it('lets an organization Member outside the project read the sprint', async () => {
      const w = await world();
      const sprintId = await planned(w);

      const res = await read(w, 1, w.gleb.cookie).expect(200);

      expect(sprintOverviewResponseSchema.parse(res.body).sprint.id).toBe(sprintId);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      await planned(w);
      const stranger = await kit.signUp({ name: 'Ольга' });

      const res = await read(w, 1, stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization of the same Owner', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      await kit
        .send('post', w.base('BET', beta.id), w.anna.cookie)
        .send(sprint('Спринт 1', '2027-01-04', '2027-01-17'))
        .expect(201);

      const res = await read(w, 1, w.anna.cookie, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('GET /sprints', () => {
    type World = Awaited<ReturnType<typeof world>>;

    /** Writes a sprint directly, because the API cannot set its completion time. */
    const stored = async (
      w: World,
      number: number,
      status: 'planned' | 'active' | 'completed',
      completedAt: string | null = null,
      { key = 'TKT', orgId = w.org.id } = {},
    ) => {
      const project = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: orgId, key },
      });
      const id = newId();
      await kit.prisma.sprint.create({
        data: {
          id,
          organizationId: orgId,
          projectId: project.id,
          number,
          name: `Спринт ${number}`,
          status,
          goal: status === 'planned' ? null : 'Запустить онбординг',
          startDate: new Date('2027-01-04'),
          endDate: new Date('2027-01-17'),
          committedPoints: status === 'planned' ? null : 8,
          completedPoints: status === 'completed' ? 5 : null,
          completedAt: completedAt === null ? null : new Date(completedAt),
        },
      });
      return id;
    };

    const history = (w: World, cookie = w.anna.cookie, key = 'TKT') =>
      kit.send('get', w.base(key), cookie);

    const numbersOf = async (w: World) => {
      const res = await history(w).expect(200);
      return sprintHistoryResponseSchema.parse(res.body).sprints.map((item) => item.sprint.number);
    };

    it('returns a completed sprint with its goal, dates, commitment and completed points', async () => {
      const w = await world();
      const id = await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');

      const res = await history(w).expect(200);

      expect(sprintHistoryResponseSchema.parse(res.body)).toEqual({
        sprints: [
          {
            sprint: {
              id,
              number: 1,
              name: 'Спринт 1',
              status: 'completed',
              goal: 'Запустить онбординг',
              committedPoints: 8,
              startDate: '2027-01-04',
              endDate: '2027-01-17',
            },
            completedPoints: 5,
            finalPulse: null,
          },
        ],
      });
    });

    it('returns the final Pulse of each sprint, empty for a sprint without one', async () => {
      const w = await world();
      await stored(w, 1, 'completed', '2027-01-03T12:00:00Z');
      const second = await stored(w, 2, 'completed', '2027-01-17T12:00:00Z');
      await kit.prisma.sprint.update({
        where: { id: second },
        data: { finalPulseScore: 76, finalPulseZone: 'skip' },
      });

      const res = await history(w).expect(200);

      expect(
        sprintHistoryResponseSchema
          .parse(res.body)
          .sprints.map((item) => [item.sprint.name, item.finalPulse]),
      ).toEqual([
        ['Спринт 2', { score: 76, zone: 'skip' }],
        ['Спринт 1', null],
      ]);
    });

    it('leaves out the active and the planned sprints', async () => {
      const w = await world();
      await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');
      await stored(w, 2, 'active');
      await stored(w, 3, 'planned');

      expect(await numbersOf(w)).toEqual([1]);
    });

    it('answers 200 with an empty list when the project has only a planned sprint', async () => {
      const w = await world();
      await planned(w);

      const res = await history(w).expect(200);

      expect(res.body).toEqual({ sprints: [] });
    });

    it('orders by completion time, not by sprint number', async () => {
      const w = await world();
      await stored(w, 2, 'completed', '2027-02-01T12:00:00Z');
      await stored(w, 1, 'completed', '2027-03-01T12:00:00Z');

      expect(await numbersOf(w)).toEqual([1, 2]);
    });

    it('puts the higher number first when two sprints were completed at the same time', async () => {
      const w = await world();
      await stored(w, 1, 'completed', '2027-02-01T12:00:00Z');
      await stored(w, 2, 'completed', '2027-02-01T12:00:00Z');

      expect(await numbersOf(w)).toEqual([2, 1]);
    });

    it('lets an organization Member outside the project read the history', async () => {
      const w = await world();
      const id = await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');

      const res = await history(w, w.gleb.cookie).expect(200);

      const { sprints } = sprintHistoryResponseSchema.parse(res.body);
      expect(sprints.map((item) => item.sprint.id)).toEqual([id]);
    });

    it('returns only the sprints of the project in the address', async () => {
      const w = await world();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects`, w.anna.cookie)
        .send({ name: 'WEB', key: 'WEB' })
        .expect(201);
      const own = await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');
      await stored(w, 1, 'completed', '2027-01-18T12:00:00Z', { key: 'WEB' });

      const res = await history(w).expect(200);

      const { sprints } = sprintHistoryResponseSchema.parse(res.body);
      expect(sprints.map((item) => item.sprint.id)).toEqual([own]);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');
      const stranger = await kit.signUp({ name: 'Ольга' });

      const res = await history(w, stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization of the same Owner', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      await stored(w, 1, 'completed', '2027-01-17T12:00:00Z', { key: 'BET', orgId: beta.id });

      const res = await history(w, w.anna.cookie, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });
});
