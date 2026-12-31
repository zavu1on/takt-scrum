import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  sprintBurndownResponseSchema,
  sprintDefaultsResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
  sprintSchema,
  startedSprintsResponseSchema,
  velocityReportResponseSchema,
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

    it('answers 400 for NUL in the goal and leaves the sprint planned', async () => {
      const w = await world();
      const sprintId = await planned(w);
      await addIssue(w, sprintId, 'A', 5);

      await start(w, w.anna.cookie, sprintId, startBody({ goal: 'а\u0000б' })).expect(400);

      await stillPlanned(sprintId);
      await start(w, w.anna.cookie, sprintId, startBody({ goal: 'аб' })).expect(200);
      expect(await rowOf(sprintId)).toMatchObject({ status: 'active', goal: 'аб' });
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

    it('answers 400 for NUL in the name of the next sprint and changes nothing', async () => {
      const w = await world();
      const { sprintId } = await activeSprint(w, [3, 'in_progress']);
      const before = await stored(w);

      await complete(w, sprintId, { ...NEXT, newSprintName: 'а\u0000б' }).expect(400);

      expect(await stored(w)).toEqual(before);
      await complete(w, sprintId, { ...NEXT, newSprintName: 'аб' }).expect(200);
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
        velocitySprints: 0,
        scopeChanges: [],
        report: null,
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
        velocitySprints: 3,
        scopeChanges: [],
      });
    });

    it('returns no velocity and zero sprints in it before the first completion', async () => {
      const w = await world();
      await planned(w);

      expect(await overviewOf(w, 1)).toMatchObject({ velocity: null, velocitySprints: 0 });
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

  describe('GET /sprints/started', () => {
    type World = Awaited<ReturnType<typeof world>>;

    const started = (w: World, cookie = w.anna.cookie, key = 'TKT') =>
      kit.send('get', `${w.base(key)}/started`, cookie);

    /** Writes a sprint directly, because the API cannot set its completion time. */
    const stored = async (
      w: World,
      number: number,
      status: 'planned' | 'active' | 'completed',
      completedAt: string | null = null,
    ) => {
      const project = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: w.org.id, key: 'TKT' },
      });
      await kit.prisma.sprint.create({
        data: {
          id: newId(),
          organizationId: w.org.id,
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
    };

    const namesOf = async (w: World, cookie = w.anna.cookie) => {
      const res = await started(w, cookie).expect(200);
      return startedSprintsResponseSchema.parse(res.body).sprints.map((item) => item.name);
    };

    it('returns the active sprint, then the completed ones from the last completed to the first', async () => {
      const w = await world();
      await stored(w, 1, 'completed', '2027-01-17T12:00:00Z');
      await stored(w, 2, 'completed', '2027-01-31T12:00:00Z');
      await stored(w, 3, 'active');
      await stored(w, 4, 'planned');

      expect(await namesOf(w)).toEqual(['Спринт 3', 'Спринт 2', 'Спринт 1']);
    });

    it('answers 200 with an empty list when no sprint is started', async () => {
      const w = await world();
      await planned(w);

      const res = await started(w).expect(200);

      expect(res.body).toEqual({ sprints: [] });
    });

    it('lets an organization Member outside the project read the started sprints', async () => {
      const w = await world();
      await stored(w, 1, 'active');

      expect(await namesOf(w, w.gleb.cookie)).toEqual(['Спринт 1']);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      const stranger = await kit.signUp({ name: 'Ольга' });

      const res = await started(w, stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization of the same Owner', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);

      const res = await started(w, w.anna.cookie, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('GET /sprints/velocity', () => {
    type World = Awaited<ReturnType<typeof world>>;

    const velocity = (w: World, cookie = w.anna.cookie, key = 'TKT') =>
      kit.send('get', `${w.base(key)}/velocity`, cookie);

    const reportOf = async (w: World, cookie = w.anna.cookie) =>
      velocityReportResponseSchema.parse((await velocity(w, cookie).expect(200)).body);

    const projectUrl = (w: World) => `/api/organizations/${w.org.id}/projects/TKT`;

    /** Writes a sprint directly, because the API cannot set its completion time. */
    const stored = async (
      w: World,
      number: number,
      status: 'planned' | 'active' | 'completed',
      { committedPoints = 0, completedPoints = 0, key = 'TKT' } = {},
    ) => {
      const project = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: w.org.id, key },
      });
      await kit.prisma.sprint.create({
        data: {
          id: newId(),
          organizationId: w.org.id,
          projectId: project.id,
          number,
          name: `Спринт ${number}`,
          status,
          startDate: new Date('2026-12-07'),
          endDate: new Date('2026-12-20'),
          committedPoints: status === 'planned' ? null : committedPoints,
          completedPoints: status === 'completed' ? completedPoints : null,
          completedAt: status === 'completed' ? new Date(Date.UTC(2026, 11, number)) : null,
        },
      });
    };

    const createIssue = async (w: World, storyPoints: number) => {
      const res = await kit
        .send('post', `${projectUrl(w)}/issues`, w.anna.cookie)
        .send({ type: 'task', title: 'Задача', storyPoints })
        .expect(201);
      return res.body.id as string;
    };

    const start = (w: World, sprintId: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/start`, w.anna.cookie)
        .send({ goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);

    const setDone = (w: World, issueId: string) =>
      kit
        .send('patch', `${projectUrl(w)}/issues/${issueId}`, w.anna.cookie)
        .send({ status: 'done' })
        .expect(200);

    const complete = (w: World, sprintId: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/complete`, w.anna.cookie)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

    it('returns the completed sprints from the earliest with their average', async () => {
      const w = await world();
      await stored(w, 1, 'completed', { committedPoints: 20, completedPoints: 10 });
      await stored(w, 2, 'completed', { committedPoints: 20, completedPoints: 20 });
      await stored(w, 3, 'completed', { committedPoints: 22, completedPoints: 21 });
      await stored(w, 4, 'completed', { committedPoints: 18, completedPoints: 22 });
      await stored(w, 5, 'active', { committedPoints: 9 });
      await stored(w, 6, 'planned');

      expect(await reportOf(w)).toEqual({
        sprints: [
          { number: 1, name: 'Спринт 1', committedPoints: 20, completedPoints: 10 },
          { number: 2, name: 'Спринт 2', committedPoints: 20, completedPoints: 20 },
          { number: 3, name: 'Спринт 3', committedPoints: 22, completedPoints: 21 },
          { number: 4, name: 'Спринт 4', committedPoints: 18, completedPoints: 22 },
        ],
        average: 18.25,
      });
    });

    it('returns an empty list and no average before the first completion', async () => {
      const w = await world();
      await stored(w, 1, 'active', { committedPoints: 5 });

      expect(await reportOf(w)).toEqual({ sprints: [], average: null });
    });

    it('keeps the commitment of the start and counts the issue added after it as done', async () => {
      const w = await world();
      const sprintId = await planned(w);
      const first = await addIssue(w, sprintId, 'Первая', 5);
      await start(w, sprintId);
      await createIssue(w, 2);
      const added = await addIssue(w, sprintId, 'Третья', 3);
      expect(added.number).toBe(3);
      await setDone(w, first.id);
      await setDone(w, added.id);
      await complete(w, sprintId);

      expect((await reportOf(w)).sprints).toMatchObject([
        { number: 1, committedPoints: 5, completedPoints: 8 },
      ]);
    });

    it('does not change when a done issue is deleted after the completion', async () => {
      const w = await world();
      const sprintId = await planned(w);
      const done = await addIssue(w, sprintId, 'Первая', 5);
      await addIssue(w, sprintId, 'Вторая', 3);
      await start(w, sprintId);
      await setDone(w, done.id);
      await complete(w, sprintId);
      await kit.send('delete', `${projectUrl(w)}/issues/${done.id}`, w.anna.cookie).expect(204);

      expect((await reportOf(w)).sprints).toMatchObject([
        { number: 1, committedPoints: 8, completedPoints: 5 },
      ]);
    });

    it('lets a member of the organization outside the project read the report', async () => {
      const w = await world();
      await stored(w, 1, 'completed');

      expect((await reportOf(w, w.gleb.cookie)).sprints).toMatchObject([{ name: 'Спринт 1' }]);
    });

    it('leaves out the sprints of a neighbouring project', async () => {
      const w = await world();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects`, w.anna.cookie)
        .send({ name: 'Web', key: 'WEB' })
        .expect(201);
      await stored(w, 1, 'completed', { completedPoints: 5 });
      await stored(w, 1, 'completed', { completedPoints: 40, key: 'WEB' });

      expect((await reportOf(w)).sprints).toMatchObject([{ number: 1, completedPoints: 5 }]);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      const stranger = await kit.signUp({ name: 'Ольга' });

      const res = await velocity(w, stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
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

      const res = await velocity(w, w.anna.cookie, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('GET /sprints/:sprintNumber/burndown', () => {
    type World = Awaited<ReturnType<typeof world>>;

    /** A moment of January 2027 at the given time of Moscow, the timezone of the organization. */
    const at = (day: number, time = '10:00') =>
      new Date(`2027-01-${String(day).padStart(2, '0')}T${time}:00+03:00`).toISOString();

    const burndown = (w: World, number: number | string, now: string, cookie = w.anna.cookie) =>
      kit.send('get', `${w.base()}/${number}/burndown`, cookie).set('X-Takt-Now', now);

    const burndownOf = async (w: World, now: string) =>
      sprintBurndownResponseSchema.parse((await burndown(w, 1, now).expect(200)).body);

    const remainingOf = async (w: World, now: string) => {
      const body = await burndownOf(w, now);
      return body.days.map((day) => day.remaining);
    };

    const projectUrl = (w: World) => `/api/organizations/${w.org.id}/projects/TKT`;

    const createIssue = async (w: World, storyPoints: number, now: string) => {
      const res = await kit
        .send('post', `${projectUrl(w)}/issues`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .send({ type: 'task', title: 'Задача', storyPoints })
        .expect(201);
      return res.body.id as string;
    };

    const moveTo = (w: World, issueId: string, sprintId: string | null, now: string) =>
      kit
        .send('put', `${projectUrl(w)}/issues/${issueId}/backlog-position`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .send({ sprintId, afterIssueId: null })
        .expect(204);

    const change = (w: World, issueId: string, body: object, now: string) =>
      kit
        .send('patch', `${projectUrl(w)}/issues/${issueId}`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .send(body)
        .expect(200);

    const start = (w: World, sprintId: string, now: string, startDate: string, endDate: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/start`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .send({ goal: 'Запустить онбординг', startDate, endDate })
        .expect(200);

    /**
     * "Спринт 1" from 4 to 17 January, started on 4 January at 10:00 with `TKT-1` of 5, `TKT-2`
     * of 2 and `TKT-3` of 13 SP.
     */
    const startedSprint = async (w: World) => {
      const sprintId = await planned(w);
      const ids: string[] = [];
      for (const points of [5, 2, 13]) {
        const id = await createIssue(w, points, at(4, '09:00'));
        await moveTo(w, id, sprintId, at(4, '09:00'));
        ids.push(id);
      }
      await start(w, sprintId, at(4), '2027-01-04', '2027-01-17');
      return { sprintId, first: ids[0]!, second: ids[1]!, third: ids[2]! };
    };

    const emptyDays = (count: number) => Array<null>(count).fill(null);

    it('returns the burndown of a week of work', async () => {
      const w = await world();
      const { sprintId, first, second } = await startedSprint(w);
      await change(w, first, { status: 'done' }, at(5));
      const added = await createIssue(w, 3, at(7, '09:00'));
      await moveTo(w, added, sprintId, at(7));
      await change(w, first, { status: 'in_progress' }, at(8));
      await change(w, second, { status: 'done' }, at(9));

      const body = await burndownOf(w, at(11));

      expect(body).toMatchObject({
        sprint: { id: sprintId, number: 1, status: 'active', committedPoints: 20 },
        unit: 'points',
        committed: 20,
        unestimatedIssues: 0,
        start: { date: '2027-01-04', remaining: 20 },
        today: '2027-01-11',
      });
      expect(body.days.map((day) => day.date)).toEqual(
        Array.from({ length: 14 }, (_, index) => `2027-01-${String(index + 4).padStart(2, '0')}`),
      );
      expect(body.days.map((day) => day.remaining)).toEqual([
        20,
        15,
        15,
        18,
        23,
        21,
        21,
        21,
        ...emptyDays(6),
      ]);
    });

    it('shows only the start and the first day on the first day of the sprint', async () => {
      const w = await world();
      await startedSprint(w);

      const body = await burndownOf(w, at(4, '12:00'));

      expect(body.start.remaining).toBe(20);
      expect(body.days.map((day) => day.remaining)).toEqual([20, ...emptyDays(13)]);
    });

    it('counts an issue that left and came back with its new estimate from the day of return', async () => {
      const w = await world();
      const { sprintId, first } = await startedSprint(w);
      await moveTo(w, first, null, at(5));
      await change(w, first, { storyPoints: 8 }, at(6));
      await moveTo(w, first, sprintId, at(7));

      const remaining = await remainingOf(w, at(8));

      expect(remaining.slice(1, 4)).toEqual([15, 15, 23]);
    });

    it('takes a deleted issue out from the day of the deletion', async () => {
      const w = await world();
      const { first } = await startedSprint(w);
      await kit
        .send('delete', `${projectUrl(w)}/issues/${first}`, w.anna.cookie)
        .set('X-Takt-Now', at(5))
        .expect(204);

      const remaining = await remainingOf(w, at(6));

      expect(remaining.slice(0, 3)).toEqual([20, 15, 15]);
    });

    const complete = (w: World, sprintId: string, now: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/complete`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

    it('ends the remaining work of a sprint completed early on the completion day', async () => {
      const w = await world();
      const { sprintId, first, second } = await startedSprint(w);
      await change(w, first, { status: 'done' }, at(5));
      await change(w, second, { status: 'done' }, at(5));
      await complete(w, sprintId, at(14));

      const body = await burndownOf(w, at(20));

      expect(body.today).toBeNull();
      expect(body.days.at(-1)).toMatchObject({ date: '2027-01-17', ideal: 0 });
      expect(body.days.slice(10).map((day) => day.remaining)).toEqual([13, ...emptyDays(3)]);
    });

    it('does not change after the completion when issues change later', async () => {
      const w = await world();
      const { sprintId, first, third } = await startedSprint(w);
      await change(w, first, { status: 'done' }, at(5));
      await complete(w, sprintId, at(15));
      await change(w, first, { status: 'in_progress' }, at(18));
      await change(w, third, { storyPoints: 21 }, at(18, '11:00'));

      const remaining = await remainingOf(w, at(19));

      expect(remaining.slice(11)).toEqual([15, null, null]);
    });

    it('lists the scope changes from the oldest with their days', async () => {
      const w = await world();
      const { sprintId, first, second } = await startedSprint(w);
      await change(w, second, { storyPoints: 5 }, at(6));
      const added = await createIssue(w, 3, at(7, '09:00'));
      await moveTo(w, added, sprintId, at(7));
      await moveTo(w, first, null, at(8));

      const { scopeChanges } = await burndownOf(w, at(11));

      expect(scopeChanges).toMatchObject([
        {
          date: '2027-01-06',
          kind: 'estimate_changed',
          issue: { key: 'TKT-2', title: 'Задача', deleted: false },
          pointsBefore: 2,
          pointsAfter: 5,
          actor: { name: 'Анна' },
          occurredAt: at(6),
        },
        { date: '2027-01-07', kind: 'added', issue: { key: 'TKT-4' }, pointsAfter: 3 },
        { date: '2027-01-08', kind: 'removed', issue: { key: 'TKT-1' }, pointsBefore: 5 },
      ]);
    });

    it('draws the ideal line by the working days the organization has now', async () => {
      const w = await world();
      await startedSprint(w);
      await kit
        .send('patch', `/api/organizations/${w.org.id}`, w.anna.cookie)
        .set('X-Takt-Now', at(11, '09:00'))
        .send({ workingDays: [1, 2, 3, 4] })
        .expect(200);

      const { days } = await burndownOf(w, at(11));

      expect(days.find((day) => day.date === '2027-01-04')?.ideal).toBe(17.5);
      expect(days.slice(3, 7).map((day) => day.ideal)).toEqual([10, 10, 10, 10]);
      expect(days.find((day) => day.date === '2027-01-08')?.working).toBe(false);
    });

    it('answers 409 SPRINT_TOO_LONG for a sprint of 367 days', async () => {
      const w = await world();
      const sprintId = await planned(w);
      const issue = await createIssue(w, 5, at(1, '09:00'));
      await moveTo(w, issue, sprintId, at(1, '09:00'));
      await start(w, sprintId, at(1), '2027-01-01', '2028-01-02');

      const res = await burndown(w, 1, at(4)).expect(409);

      expect(errorOf(res.body).code).toBe('SPRINT_TOO_LONG');
    });

    it('answers 409 SPRINT_NOT_STARTED for a planned sprint', async () => {
      const w = await world();
      await planned(w);
      await planned(w, 'Спринт 2');

      const res = await burndown(w, 2, at(5)).expect(409);

      expect(errorOf(res.body).code).toBe('SPRINT_NOT_STARTED');
    });

    it.each(['99', 'abc'])('answers 404 SPRINT_NOT_FOUND for the number %s', async (number) => {
      const w = await world();
      await startedSprint(w);

      const res = await burndown(w, number, at(5)).expect(404);

      expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
    });

    it('gives an organization Member outside the project the same burndown as the Lead', async () => {
      const w = await world();
      await startedSprint(w);

      const viewer = await burndown(w, 1, at(5), w.gleb.cookie).expect(200);
      const lead = await burndown(w, 1, at(5)).expect(200);

      expect(viewer.body).toEqual(lead.body);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      await startedSprint(w);
      const stranger = await kit.signUp({ name: 'Ольга' });

      const res = await burndown(w, 1, at(5), stranger.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });
  });

  describe('report of a completed sprint', () => {
    type World = Awaited<ReturnType<typeof world>>;

    const issuesUrl = (w: World) => `/api/organizations/${w.org.id}/projects/TKT/issues`;

    const overviewOf = async (w: World, number: number, cookie = w.anna.cookie) =>
      sprintOverviewResponseSchema.parse(
        (await kit.send('get', `${w.base()}/${number}`, cookie).expect(200)).body,
      );

    const change = (w: World, issueId: string, body: object) =>
      kit
        .send('patch', `${issuesUrl(w)}/${issueId}`, w.anna.cookie)
        .send(body)
        .expect(200);

    const moveTo = (w: World, issueId: string, sprintId: string | null) =>
      kit
        .send('put', `${issuesUrl(w)}/${issueId}/backlog-position`, w.anna.cookie)
        .send({ sprintId, afterIssueId: null })
        .expect(204);

    const remove = (w: World, issueId: string) =>
      kit.send('delete', `${issuesUrl(w)}/${issueId}`, w.anna.cookie).expect(204);

    const start = (w: World, sprintId: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/start`, w.anna.cookie)
        .send({ goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);

    const complete = (w: World, sprintId: string) =>
      kit
        .send('post', `${w.base()}/${sprintId}/complete`, w.anna.cookie)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

    /** «Тихий спринт» before the completion: `TKT-1` to `TKT-3` of 5, 3 and 2 SP, the first done. */
    const quietSprint = async () => {
      const w = await world();
      const sprintId = await planned(w);
      const { id: first } = await addIssue(w, sprintId, 'Первая', 5);
      const { id: second } = await addIssue(w, sprintId, 'Вторая', 3);
      const { id: third } = await addIssue(w, sprintId, 'Третья', 2);
      await start(w, sprintId);
      await change(w, first, { status: 'done' });
      return { w, sprintId, first, second, third };
    };

    /** «Обычный спринт», completed: `TKT-4` added, `TKT-2` re-estimated, `TKT-3` removed. */
    const ordinarySprint = async () => {
      const quiet = await quietSprint();
      const { w, sprintId, second, third } = quiet;
      await addIssue(w, sprintId, 'Четвёртая', 3);
      await change(w, second, { storyPoints: 5 });
      await moveTo(w, third, null);
      await complete(w, sprintId);
      return quiet;
    };

    const ordinaryPoints = {
      committed: 10,
      added: 3,
      estimateChange: 2,
      completed: 5,
      carriedOver: 8,
      removed: 2,
    };

    it('returns the sums and the issues of the ordinary sprint by number', async () => {
      const { w } = await ordinarySprint();

      const { report } = await overviewOf(w, 1);

      expect(report?.points).toEqual(ordinaryPoints);
      expect(report?.issues.map((issue) => [issue.key, issue.title, issue.deleted])).toEqual([
        ['TKT-1', 'Первая', false],
        ['TKT-2', 'Вторая', false],
        ['TKT-3', 'Третья', false],
        ['TKT-4', 'Четвёртая', false],
      ]);
    });

    it('returns no report for an active and for a planned sprint', async () => {
      const { w } = await quietSprint();
      await planned(w, 'Спринт 2');

      expect((await overviewOf(w, 1)).report).toBeNull();
      expect((await overviewOf(w, 2)).report).toBeNull();
    });

    it('gives an organization Member outside the project the same report as the Lead', async () => {
      const { w } = await ordinarySprint();

      const viewer = await overviewOf(w, 1, w.gleb.cookie);
      const lead = await overviewOf(w, 1);

      expect(viewer.report).toEqual(lead.report);
      expect(viewer.report?.points).toEqual(ordinaryPoints);
    });

    type Quiet = Awaited<ReturnType<typeof quietSprint>>;

    interface Equality {
      points: number[];
      issues: number[];
      places: Record<string, (string | number | null)[]>;
    }

    /**
     * The report of `Спринт 1` as the equality reads it. «Коммит» and «Выполнено» must also be the
     * numbers that the start and the completion wrote into the sprint.
     */
    const equalityOf = async (w: World): Promise<Equality> => {
      const { sprint, completedPoints, report } = await overviewOf(w, 1);
      if (report === null) throw new Error('The sprint has no report');
      const { points, issues } = report;
      expect(points.committed).toBe(sprint.committedPoints);
      expect(points.completed).toBe(completedPoints);
      const count = (matches: (issue: (typeof issues)[number]) => boolean) =>
        issues.filter(matches).length;
      return {
        /** Committed + added + estimate change = completed + carried over + removed. */
        points: [
          points.committed,
          points.added,
          points.estimateChange,
          points.completed,
          points.carriedOver,
          points.removed,
        ],
        /** Committed + added = completed + carried over + removed. */
        issues: [
          count((issue) => issue.committed),
          count((issue) => !issue.committed),
          count((issue) => issue.outcome === 'done'),
          count((issue) => issue.outcome === 'carried_over'),
          count((issue) => issue.outcome === 'removed'),
        ],
        /** For each issue: where from, how it ended, the first and the last estimate. */
        places: Object.fromEntries(
          issues.map((issue) => [
            issue.key,
            [
              issue.committed ? 'committed' : 'added',
              issue.outcome,
              issue.firstPoints,
              issue.lastPoints,
              ...(issue.deleted ? ['deleted'] : []),
            ],
          ]),
        ),
      };
    };

    const untouched = {
      'TKT-1': ['committed', 'done', 5, 5],
      'TKT-2': ['committed', 'carried_over', 3, 3],
      'TKT-3': ['committed', 'carried_over', 2, 2],
    };
    const quietEquality = {
      points: [10, 0, 0, 5, 5, 0],
      issues: [3, 0, 1, 2, 0],
      places: untouched,
    };

    it('reads the ordinary sprint as 10 + 3 + 2 = 5 + 8 + 2 and 3 + 1 = 1 + 2 + 1', async () => {
      const { w } = await ordinarySprint();

      expect(await equalityOf(w)).toEqual({
        points: [10, 3, 2, 5, 8, 2],
        issues: [3, 1, 1, 2, 1],
        places: {
          'TKT-1': ['committed', 'done', 5, 5],
          'TKT-2': ['committed', 'carried_over', 3, 5],
          'TKT-3': ['committed', 'removed', 2, 2],
          'TKT-4': ['added', 'carried_over', 3, 3],
        },
      });
    });

    it.each<{
      rule: string;
      act: (quiet: Quiet) => Promise<unknown>;
      expected: Equality;
    }>([
      {
        rule: 'counts an added issue that is not done as added and carried over',
        act: ({ w, sprintId }) => addIssue(w, sprintId, 'Четвёртая', 3),
        expected: {
          points: [10, 3, 0, 5, 8, 0],
          issues: [3, 1, 1, 3, 0],
          places: { ...untouched, 'TKT-4': ['added', 'carried_over', 3, 3] },
        },
      },
      {
        rule: 'counts an added issue that left again as added and removed',
        act: async ({ w, sprintId }) => {
          const { id } = await addIssue(w, sprintId, 'Четвёртая', 3);
          await moveTo(w, id, null);
        },
        expected: {
          points: [10, 3, 0, 5, 5, 3],
          issues: [3, 1, 1, 2, 1],
          places: { ...untouched, 'TKT-4': ['added', 'removed', 3, 3] },
        },
      },
      {
        rule: 'keeps a committed issue that left, got a new estimate and came back as committed',
        act: async ({ w, sprintId, second }) => {
          await moveTo(w, second, null);
          await change(w, second, { storyPoints: 5 });
          await moveTo(w, second, sprintId);
        },
        expected: {
          points: [10, 0, 2, 5, 7, 0],
          issues: [3, 0, 1, 2, 0],
          places: { ...untouched, 'TKT-2': ['committed', 'carried_over', 3, 5] },
        },
      },
      {
        rule: 'counts an added issue that left and came back once',
        act: async ({ w, sprintId }) => {
          const { id } = await addIssue(w, sprintId, 'Четвёртая', 3);
          await moveTo(w, id, null);
          await moveTo(w, id, sprintId);
        },
        expected: {
          points: [10, 3, 0, 5, 8, 0],
          issues: [3, 1, 1, 3, 0],
          places: { ...untouched, 'TKT-4': ['added', 'carried_over', 3, 3] },
        },
      },
      {
        rule: 'counts an issue deleted before the completion as removed',
        act: ({ w, third }) => remove(w, third),
        expected: {
          points: [10, 0, 0, 5, 3, 2],
          issues: [3, 0, 1, 1, 1],
          places: { ...untouched, 'TKT-3': ['committed', 'removed', 2, 2, 'deleted'] },
        },
      },
      {
        rule: 'counts a done issue that left the sprint as removed',
        act: ({ w, first }) => moveTo(w, first, null),
        expected: {
          points: [10, 0, 0, 0, 5, 5],
          issues: [3, 0, 0, 2, 1],
          places: { ...untouched, 'TKT-1': ['committed', 'removed', 5, 5] },
        },
      },
      {
        rule: 'counts an issue without an estimate as 0 SP and as one issue',
        act: ({ w, sprintId }) => addIssue(w, sprintId, 'Без оценки'),
        expected: {
          points: [10, 0, 0, 5, 5, 0],
          issues: [3, 1, 1, 3, 0],
          places: { ...untouched, 'TKT-4': ['added', 'carried_over', null, null] },
        },
      },
    ])('$rule', async ({ act, expected }) => {
      const quiet = await quietSprint();
      await act(quiet);
      await complete(quiet.w, quiet.sprintId);

      expect(await equalityOf(quiet.w)).toEqual(expected);
    });

    it.each<{
      rule: string;
      act: (quiet: Quiet) => Promise<unknown>;
      expected: Equality;
    }>([
      {
        rule: 'keeps a done issue as completed when it goes back to work after the completion',
        act: ({ w, first }) => change(w, first, { status: 'in_progress' }),
        expected: quietEquality,
      },
      {
        rule: 'keeps a done issue as completed and marks it when it is deleted after the completion',
        act: ({ w, first }) => remove(w, first),
        expected: {
          ...quietEquality,
          places: { ...untouched, 'TKT-1': ['committed', 'done', 5, 5, 'deleted'] },
        },
      },
      {
        rule: 'keeps the estimate of the completion when it changes afterwards',
        act: ({ w, second }) => change(w, second, { storyPoints: 8 }),
        expected: quietEquality,
      },
    ])('$rule', async ({ act, expected }) => {
      const quiet = await quietSprint();
      await complete(quiet.w, quiet.sprintId);
      await act(quiet);

      expect(await equalityOf(quiet.w)).toEqual(expected);
    });
  });

  describe('a name that cannot be stored', () => {
    it('answers 400 for NUL in the name and creates no sprint', async () => {
      const w = await world();

      await w.create(w.anna.cookie, sprint('а\u0000б', '2027-01-04', '2027-01-17')).expect(400);

      expect(await sprintCount(w.org.id)).toBe(0);
      await w.create(w.anna.cookie, sprint('аб', '2027-01-04', '2027-01-17')).expect(201);
    });
  });
});
