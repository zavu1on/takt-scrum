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
  describe('PUT /issues/:issueId/backlog-position', () => {
    /** Creates the issues "T1", "T2", ... of `TKT` and returns their ids by number. */
    const seed = async (w: Awaited<ReturnType<typeof world>>, count: number, key = 'TKT') => {
      const ids: string[] = [];
      for (let number = 1; number <= count; number += 1) {
        const res = await w
          .create(w.anna.cookie, { type: 'task', title: `T${number}` }, key)
          .expect(201);
        ids.push(issueSummarySchema.parse(res.body).id);
      }
      return ids;
    };
    const move = (
      w: Awaited<ReturnType<typeof world>>,
      cookie: string[],
      issueId: string,
      body: object,
      key = 'TKT',
    ) => kit.send('put', `${w.issuesUrl(key)}/${issueId}/backlog-position`, cookie).send(body);
    const order = async (w: Awaited<ReturnType<typeof world>>, cookie = w.anna.cookie) => {
      const res = await w.backlog(cookie).expect(200);
      return backlogResponseSchema.parse(res.body).sections[0]!.issues.map((issue) => issue.key);
    };

    it('moves an issue down', async () => {
      const w = await world();
      const [t1, t2] = await seed(w, 3);

      await move(w, w.anna.cookie, t1!, { afterIssueId: t2 }).expect(204);

      expect(await order(w)).toEqual(['TKT-2', 'TKT-1', 'TKT-3']);
    });

    it('moves an issue up', async () => {
      const w = await world();
      const [t1, , t3] = await seed(w, 3);

      await move(w, w.anna.cookie, t3!, { afterIssueId: t1 }).expect(204);

      expect(await order(w)).toEqual(['TKT-1', 'TKT-3', 'TKT-2']);
    });

    it('moves an issue to the top', async () => {
      const w = await world();
      const [, , t3] = await seed(w, 3);

      await move(w, w.anna.cookie, t3!, { afterIssueId: null }).expect(204);

      expect(await order(w)).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
    });

    it('moves an issue to the end', async () => {
      const w = await world();
      const [t1, , t3] = await seed(w, 3);

      await move(w, w.anna.cookie, t1!, { afterIssueId: t3 }).expect(204);

      expect(await order(w)).toEqual(['TKT-2', 'TKT-3', 'TKT-1']);
    });

    it('keeps the ranks when the issue is put after its predecessor', async () => {
      const w = await world();
      const [t1, t2] = await seed(w, 3);
      const ranks = () =>
        kit.prisma.issue
          .findMany({ where: { organizationId: w.org.id }, orderBy: { number: 'asc' } })
          .then((rows) => rows.map((row) => [row.backlogRank, row.updatedAt.getTime()]));
      const before = await ranks();

      await move(w, w.anna.cookie, t2!, { afterIssueId: t1 }).expect(204);

      expect(await ranks()).toEqual(before);
      expect(await order(w)).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
    });

    it('puts a new issue at the end after a move', async () => {
      const w = await world();
      const [, t2] = await seed(w, 2);
      await move(w, w.anna.cookie, t2!, { afterIssueId: null }).expect(204);

      await w.create(w.anna.cookie, { type: 'task', title: 'T3' }).expect(201);

      expect(await order(w)).toEqual(['TKT-2', 'TKT-1', 'TKT-3']);
    });

    it('puts the issue between the anchor and its neighbour after fifty inserts', async () => {
      const w = await world();
      const [t1, ...rest] = await seed(w, 52);

      for (const id of rest.slice(1)) {
        await move(w, w.anna.cookie, id, { afterIssueId: t1 }).expect(204);
      }

      const keys = await order(w);
      expect(keys[0]).toBe('TKT-1');
      expect(keys.at(-1)).toBe('TKT-2');
      expect(keys).toHaveLength(52);
      expect(keys.slice(1, -1)).toEqual(
        Array.from({ length: 50 }, (_, index) => `TKT-${52 - index}`),
      );
    });

    it('answers 404 ISSUE_NOT_FOUND for an unknown issue id', async () => {
      const w = await world();
      const [t1] = await seed(w, 1);

      const res = await move(w, w.anna.cookie, '0198a7a0-0000-7000-8000-000000000000', {
        afterIssueId: t1,
      }).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 404 ISSUE_NOT_FOUND for an id that is not a UUID', async () => {
      const w = await world();

      const res = await move(w, w.anna.cookie, 'TKT-1', { afterIssueId: null }).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 404 ISSUE_NOT_FOUND for an issue of another project and keeps its rank', async () => {
      const w = await world();
      await seed(w, 1);
      const [web1] = await seed(w, 1, 'WEB');
      const before = await kit.prisma.issue.findUniqueOrThrow({ where: { id: web1! } });

      const res = await move(w, w.anna.cookie, web1!, { afterIssueId: null }).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
      const after = await kit.prisma.issue.findUniqueOrThrow({ where: { id: web1! } });
      expect(after.backlogRank).toBe(before.backlogRank);
    });

    it('answers 404 ANCHOR_ISSUE_NOT_FOUND for an anchor of another project', async () => {
      const w = await world();
      await seed(w, 1);
      const [web1] = await seed(w, 1, 'WEB');
      const [tkt1] = await kit.prisma.issue.findMany({
        where: { organizationId: w.org.id, project: { key: 'TKT' } },
      });

      const res = await move(w, w.anna.cookie, tkt1!.id, { afterIssueId: web1 }).expect(404);

      expect(errorOf(res.body).code).toBe('ANCHOR_ISSUE_NOT_FOUND');
    });

    it('answers 400 ISSUE_CANNOT_FOLLOW_ITSELF when the issue is its own anchor', async () => {
      const w = await world();
      const [t1] = await seed(w, 2);

      const res = await move(w, w.anna.cookie, t1!, { afterIssueId: t1 }).expect(400);

      expect(errorOf(res.body).code).toBe('ISSUE_CANNOT_FOLLOW_ITSELF');
      expect(await order(w)).toEqual(['TKT-1', 'TKT-2']);
    });

    it('answers 400 for a body without afterIssueId', async () => {
      const w = await world();
      const [t1] = await seed(w, 1);

      const res = await move(w, w.anna.cookie, t1!, {}).expect(400);

      expect(res.status).toBe(400);
    });

    it('lets a Member of the project move an issue', async () => {
      const w = await world();
      const [, t2] = await seed(w, 2);

      await move(w, w.gleb.cookie, t2!, { afterIssueId: null }).expect(204);

      expect(await order(w)).toEqual(['TKT-2', 'TKT-1']);
    });

    it('lets an Owner outside the project move an issue', async () => {
      const w = await world();
      const [, t2] = await seed(w, 2);

      await move(w, w.boris.cookie, t2!, { afterIssueId: null }).expect(204);

      expect(await order(w)).toEqual(['TKT-2', 'TKT-1']);
    });

    it.each([
      ['an implicit Viewer', 'vera'],
      ['an explicit Viewer', 'dina'],
    ] as const)(
      'answers 403 FORBIDDEN_PROJECT_ROLE for %s and keeps the order',
      async (_n, who) => {
        const w = await world();
        const [, t2] = await seed(w, 2);

        const res = await move(w, w[who].cookie, t2!, { afterIssueId: null }).expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect(await order(w)).toEqual(['TKT-1', 'TKT-2']);
      },
    );

    it('answers 404 PROJECT_NOT_FOUND for the project of another organization', async () => {
      const w = await world();
      const bob = await kit.signUp({ name: 'Боб' });
      const beta = await kit.createOrganization(bob.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
        .send({ name: 'Bet', key: 'BET' })
        .expect(201);
      const [t1] = await seed(w, 1);

      const res = await move(w, w.anna.cookie, t1!, { afterIssueId: null }, 'BET').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });
});
