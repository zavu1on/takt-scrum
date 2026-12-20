import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, sprintDefaultsResponseSchema, sprintSchema } from '@takt/contracts';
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
      await w.create(w.anna.cookie, sprint('Спринт 1', '2027-01-04', '2027-01-17')).expect(201);

      await w.create(w.anna.cookie, sprint('Спринт 2', '2027-01-01', '2027-01-10')).expect(201);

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
});
