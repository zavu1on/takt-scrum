import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  issueSummarySchema,
  type ISSUE_TYPES,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const errorOf = (body: unknown) => apiErrorSchema.parse(body);

describe('issues (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Acme" with the Owner Anna, who created `TKT` and `WEB` and is their Lead.
   * Vera is a Member of "Acme" outside the projects, Gleb is a Member of `TKT`,
   * Dina is a Viewer of `TKT`, and Boris is a second Owner outside the projects.
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [boris, vera, gleb, dina] = await Promise.all([
      kit.signUp({ name: 'Борис' }),
      kit.signUp({ name: 'Вера' }),
      kit.signUp({ name: 'Глеб' }),
      kit.signUp({ name: 'Дина' }),
    ]);
    for (const user of [boris, vera, gleb, dina]) {
      await kit.addMember(org.id, user.email, 'member');
    }
    await kit.prisma.membership.updateMany({
      where: { id: await kit.membershipIdOf(org.id, boris.email) },
      data: { role: 'owner' },
    });
    for (const key of ['TKT', 'WEB']) {
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
        .send({ name: key, key })
        .expect(201);
    }
    const addMember = async (email: string, role: 'member' | 'viewer') =>
      kit
        .send('post', `/api/organizations/${org.id}/projects/TKT/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, email), role })
        .expect(201);
    await addMember(gleb.email, 'member');
    await addMember(dina.email, 'viewer');
    const issuesUrl = (key = 'TKT', orgId = org.id) =>
      `/api/organizations/${orgId}/projects/${key}/issues`;
    const create = (cookie: string[], body: object, key = 'TKT') =>
      kit.send('post', issuesUrl(key), cookie).send(body);
    const backlog = (cookie: string[], key = 'TKT') =>
      kit.send('get', `/api/organizations/${org.id}/projects/${key}/backlog`, cookie);
    return { org, anna, boris, vera, gleb, dina, create, backlog, issuesUrl };
  };

  const issueCount = (projectKey: string, organizationId: string) =>
    kit.prisma.issue.count({ where: { organizationId, project: { key: projectKey } } });

  describe('POST /issues', () => {
    it('creates an issue with a key, the backlog status, medium priority and an estimate', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, { type: 'task', title: 'Настроить CI', storyPoints: 3 })
        .expect(201);

      expect(issueSummarySchema.parse(res.body)).toMatchObject({
        key: 'TKT-1',
        number: 1,
        type: 'task',
        title: 'Настроить CI',
        status: 'backlog',
        priority: 'medium',
        storyPoints: 3,
      });
    });

    it('trims the title', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, { type: 'task', title: '  Настроить CI  ' })
        .expect(201);

      expect(res.body.title).toBe('Настроить CI');
      expect(res.body.storyPoints).toBeNull();
    });

    it('accepts a title of 255 characters', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, { type: 'task', title: 'я'.repeat(255) })
        .expect(201);

      expect(res.body.title).toHaveLength(255);
    });

    it.each(['epic', 'story', 'task', 'bug'] satisfies (typeof ISSUE_TYPES)[number][])(
      'creates an issue of the type %s',
      async (type) => {
        const w = await world();

        const res = await w.create(w.anna.cookie, { type, title: 'Что-то' }).expect(201);

        expect(res.body.type).toBe(type);
      },
    );

    it.each([
      ['an unknown type', { type: 'subtask', title: 'X' }],
      ['an empty title', { type: 'task', title: '   ' }],
      ['a title of 256 characters', { type: 'task', title: 'я'.repeat(256) }],
      ['an estimate off the scale', { type: 'task', title: 'X', storyPoints: 4 }],
    ])('answers 400 for %s and saves nothing', async (_name, body) => {
      const w = await world();

      await w.create(w.anna.cookie, body).expect(400);

      expect(await issueCount('TKT', w.org.id)).toBe(0);
    });

    it('answers 400 EPIC_CANNOT_BE_ESTIMATED for an epic with an estimate', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, { type: 'epic', title: 'X', storyPoints: 5 })
        .expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_ESTIMATED');
      expect(await issueCount('TKT', w.org.id)).toBe(0);
    });

    it('creates an epic without an estimate', async () => {
      const w = await world();

      const res = await w.create(w.anna.cookie, { type: 'epic', title: 'Эпик' }).expect(201);

      expect(res.body.storyPoints).toBeNull();
    });

    it('numbers the issues of a project in order and the other project from 1', async () => {
      const w = await world();

      const keys: string[] = [];
      for (let i = 0; i < 3; i++) {
        keys.push(
          (await w.create(w.anna.cookie, { type: 'task', title: `T${i}` }).expect(201)).body.key,
        );
      }
      const web = await w.create(w.anna.cookie, { type: 'task', title: 'W' }, 'WEB').expect(201);

      expect(keys).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
      expect(web.body.key).toBe('WEB-1');
    });

    it('lets a Member of the project create an issue', async () => {
      const w = await world();

      const res = await w.create(w.gleb.cookie, { type: 'task', title: 'X' }).expect(201);

      expect(res.body.key).toBe('TKT-1');
    });

    it('lets an Owner outside the project create an issue', async () => {
      const w = await world();

      const res = await w.create(w.boris.cookie, { type: 'task', title: 'X' }).expect(201);

      expect(res.body.key).toBe('TKT-1');
    });

    it.each([
      ['an implicit Viewer', 'vera'],
      ['an explicit Viewer', 'dina'],
    ] as const)(
      'answers 403 FORBIDDEN_PROJECT_ROLE for %s and saves nothing',
      async (_name, who) => {
        const w = await world();

        const res = await w.create(w[who].cookie, { type: 'task', title: 'X' }).expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect(await issueCount('TKT', w.org.id)).toBe(0);
      },
    );

    it('answers 404 PROJECT_NOT_FOUND for an unknown project', async () => {
      const w = await world();

      const res = await w.create(w.anna.cookie, { type: 'task', title: 'X' }, 'NOPE').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization', async () => {
      const w = await world();
      const bob = await kit.signUp({ name: 'Боб' });
      const beta = await kit.createOrganization(bob.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      await kit.addMember(beta.id, w.anna.email, 'member');

      const res = await w.create(w.anna.cookie, { type: 'task', title: 'X' }, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
      expect(await issueCount('BET', beta.id)).toBe(0);
    });
  });

  describe('GET /backlog', () => {
    it('is an empty backlog section for a new project', async () => {
      const w = await world();

      const res = await w.backlog(w.anna.cookie).expect(200);

      expect(backlogResponseSchema.parse(res.body)).toEqual({
        sections: [{ kind: 'backlog', issues: [] }],
      });
    });

    it('lists the issues with keys in the order of creation', async () => {
      const w = await world();
      for (const title of ['Б', 'А', 'В']) {
        await w.create(w.anna.cookie, { type: 'bug', title, storyPoints: 2 }).expect(201);
      }

      const res = await w.backlog(w.anna.cookie).expect(200);

      const { issues } = backlogResponseSchema.parse(res.body).sections[0]!;
      expect(issues.map((issue) => [issue.key, issue.title])).toEqual([
        ['TKT-1', 'Б'],
        ['TKT-2', 'А'],
        ['TKT-3', 'В'],
      ]);
      expect(issues[0]).toMatchObject({
        type: 'bug',
        status: 'backlog',
        priority: 'medium',
        storyPoints: 2,
      });
    });

    it('lets an implicit Viewer read the backlog', async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'X' }).expect(201);

      const res = await w.backlog(w.vera.cookie).expect(200);

      expect(res.body.sections[0].issues).toHaveLength(1);
    });

    it('does not show the issues of another project', async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'X' }, 'WEB').expect(201);

      const res = await w.backlog(w.anna.cookie).expect(200);

      expect(res.body.sections[0].issues).toEqual([]);
    });

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization', async () => {
      const w = await world();
      const bob = await kit.signUp({ name: 'Боб' });
      const beta = await kit.createOrganization(bob.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);

      const res = await w.backlog(w.anna.cookie, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });
});
