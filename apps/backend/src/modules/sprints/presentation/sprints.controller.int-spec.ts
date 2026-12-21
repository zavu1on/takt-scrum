import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  sprintDefaultsResponseSchema,
  sprintSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { CalendarDate } from '../domain/calendar-date.js';

const errorOf = (body: unknown) => apiErrorSchema.parse(body);

describe('sprints (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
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
    const todayIn = async (organizationId: string) => {
      const org = await kit.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
      });
      return CalendarDate.todayIn(org.timezone, new Date());
    };

    it('proposes number 1, today and today plus 13 days for a project without sprints', async () => {
      const w = await world();
      const today = await todayIn(w.org.id);

      const res = await w.defaults(w.anna.cookie).expect(200);

      expect(sprintDefaultsResponseSchema.parse(res.body)).toEqual({
        number: 1,
        startDate: today.toString(),
        endDate: today.addDays(13).toString(),
      });
    });

    it('proposes the day after the previous sprint and number 2', async () => {
      const w = await world();
      await w.create(w.anna.cookie, sprint('Спринт 1', '2999-01-04', '2999-01-17')).expect(201);

      const res = await w.defaults(w.anna.cookie).expect(200);

      expect(res.body).toEqual({ number: 2, startDate: '2999-01-18', endDate: '2999-01-31' });
    });

    it('follows the sprint length of the project', async () => {
      const w = await world();
      await kit.prisma.project.updateMany({
        where: { organizationId: w.org.id },
        data: { defaultSprintDays: 7 },
      });
      const today = await todayIn(w.org.id);

      const res = await w.defaults(w.anna.cookie).expect(200);

      expect(res.body).toMatchObject({
        startDate: today.toString(),
        endDate: today.addDays(6).toString(),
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
      expect(await kit.prisma.sprint.count({ where: { project: { key: 'BET' } } })).toBe(0);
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

    const planned = async (
      w: Awaited<ReturnType<typeof world>>,
      name = 'Спринт 1',
      key = 'TKT',
    ) => {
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
});
