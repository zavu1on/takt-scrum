import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  issueDetailSchema,
  issueSummarySchema,
  type ISSUE_TYPES,
} from '@takt/contracts';
import type { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const errorOf = (body: unknown) => apiErrorSchema.parse(body);

/** The fields of the issue card that the tests read. */
interface Card {
  id: string;
  title: string;
  type: string;
  status: string;
  priority: string;
  storyPoints: number | null;
  description: unknown;
  acceptanceCriteria: { text: string; done: boolean }[];
  assignee: { userId: string; name: string } | null;
  epic: { id: string; key: string; title: string } | null;
  labels: { id: string; name: string; color: string }[];
  createdAt: string;
  updatedAt: string;
}

// The rich text schema is recursive, so TypeScript cannot infer a type from it without failing.
const parseCard = (body: unknown) =>
  (issueDetailSchema as unknown as z.ZodType).parse(body) as Card;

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

  const userIdOf = async (email: string) =>
    (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
  /** The history rows of an issue in the order of reading. */
  const historyRows = (issueId: string) =>
    kit.prisma.activityEvent.findMany({
      where: { issueId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  const activityCount = (organizationId: string) =>
    kit.prisma.activityEvent.count({ where: { organizationId } });

  describe('POST /issues', () => {
    it('writes one issue_created row with Anna as the author', async () => {
      const w = await world();

      const res = await w
        .create(w.anna.cookie, { type: 'task', title: 'Настроить CI' })
        .expect(201);

      const rows = await historyRows(res.body.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        type: 'issue_created',
        actorId: await userIdOf(w.anna.email),
        organizationId: w.org.id,
        payload: {},
      });
    });

    it('writes no history row when the issue is refused', async () => {
      const w = await world();

      await w.create(w.anna.cookie, { type: 'epic', title: 'X', storyPoints: 5 }).expect(400);

      expect(await activityCount(w.org.id)).toBe(0);
    });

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
  describe('GET /issues/:issueRef', () => {
    const read = (
      w: Awaited<ReturnType<typeof world>>,
      cookie: string[],
      ref: string,
      key = 'TKT',
    ) => kit.send('get', `${w.issuesUrl(key)}/${ref}`, cookie);

    it('returns a new issue with the fields of its card', async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'Настроить CI', storyPoints: 3 });

      const res = await read(w, w.anna.cookie, 'TKT-1').expect(200);

      const detail = parseCard(res.body);
      expect(detail).toMatchObject({
        key: 'TKT-1',
        number: 1,
        type: 'task',
        title: 'Настроить CI',
        status: 'backlog',
        priority: 'medium',
        storyPoints: 3,
        description: null,
        acceptanceCriteria: [],
        assignee: null,
        epic: null,
        labels: [],
        sprint: null,
        reporter: { name: 'Анна' },
      });
      expect(Number.isNaN(Date.parse(detail.createdAt))).toBe(false);
      expect(Number.isNaN(Date.parse(detail.updatedAt))).toBe(false);
    });

    it('returns the same issue by key and by UUID', async () => {
      const w = await world();
      const created = await w.create(w.anna.cookie, { type: 'bug', title: 'Баг' }).expect(201);

      const byKey = await read(w, w.anna.cookie, 'TKT-1').expect(200);
      const byId = await read(w, w.anna.cookie, created.body.id).expect(200);

      expect(byId.body).toEqual(byKey.body);
      expect(byKey.body.id).toBe(created.body.id);
    });

    it('lets an implicit Viewer read the issue', async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'X' }).expect(201);

      const res = await read(w, w.vera.cookie, 'TKT-1').expect(200);

      expect(res.body.key).toBe('TKT-1');
    });

    it.each(['TKT-99', 'hello', 'WEB-1'])('answers 404 ISSUE_NOT_FOUND for %s', async (ref) => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'X' }).expect(201);
      await w.create(w.anna.cookie, { type: 'task', title: 'W' }, 'WEB').expect(201);

      const res = await read(w, w.anna.cookie, ref).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 404 ISSUE_NOT_FOUND for a number that does not fit the database', async () => {
      const w = await world();

      const res = await read(w, w.anna.cookie, 'TKT-99999999999').expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 404 ISSUE_NOT_FOUND for the UUID of an issue of another project', async () => {
      const w = await world();
      const web = await w.create(w.anna.cookie, { type: 'task', title: 'W' }, 'WEB').expect(201);

      const res = await read(w, w.anna.cookie, web.body.id).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });
  });

  describe('PATCH /issues/:issueRef', () => {
    type World = Awaited<ReturnType<typeof world>>;

    /**
     * The `world()` plus Vera as a Member of `TKT`, Igor as a Member of "Acme" outside the project
     * (an implicit Viewer) and Oleg, who is only in "Beta".
     */
    const patchWorld = async () => {
      const w = await world();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, w.vera.email), role: 'member' })
        .expect(201);
      const igor = await kit.signUp({ name: 'Игорь' });
      await kit.addMember(w.org.id, igor.email, 'member');
      const oleg = await kit.signUp({ name: 'Олег' });
      await kit.createOrganization(oleg.cookie, 'Beta');
      const userId = async (email: string) =>
        (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
      const patch = (cookie: string[], ref: string, body: object, key = 'TKT') =>
        kit.send('patch', `${w.issuesUrl(key)}/${ref}`, cookie).send(body);
      const read = async (ref = 'TKT-1', cookie = w.anna.cookie) =>
        parseCard((await kit.send('get', `${w.issuesUrl()}/${ref}`, cookie)).body);
      const label = async (name: string, key = 'TKT') =>
        (
          await kit
            .send('post', `/api/organizations/${w.org.id}/projects/${key}/labels`, w.anna.cookie)
            .send({ name })
            .expect(201)
        ).body as { id: string; name: string; color: string };
      return { ...w, igor, oleg, userId, patch, read, label };
    };
    const seed = async (w: World, ...issues: object[]) => {
      const ids: string[] = [];
      for (const body of issues) {
        ids.push((await w.create(w.anna.cookie, body).expect(201)).body.id);
      }
      return ids;
    };
    const task = { type: 'task', title: 'Настроить CI', storyPoints: 3 };

    it('changes the priority and keeps the other fields', async () => {
      const w = await patchWorld();
      await seed(w, task);

      const res = await w.patch(w.anna.cookie, 'TKT-1', { priority: 'high' }).expect(200);

      expect(parseCard(res.body)).toMatchObject({
        priority: 'high',
        title: 'Настроить CI',
        storyPoints: 3,
        status: 'backlog',
      });
      expect(await w.read()).toEqual(res.body);
    });

    it.each([
      ['no fields', {}],
      ['a reporter', { reporter: 'user-1' }],
      ['a reporter id', { reporterId: 'user-1' }],
      ['a sprint', { sprint: null }],
      ['a key', { key: 'TKT-5' }],
    ])('answers 400 for %s and keeps the issue', async (_name, body) => {
      const w = await patchWorld();
      await seed(w, task);
      const before = await w.read();

      await w.patch(w.anna.cookie, 'TKT-1', body).expect(400);

      expect(await w.read()).toEqual(before);
    });

    it('writes issue_updated rows of a Member in the order of fields and none for the same value', async () => {
      const w = await patchWorld();
      const [issueId] = await seed(w, task);
      const vera = await w.userId(w.vera.email);

      await w.patch(w.vera.cookie, 'TKT-1', { priority: 'high', title: 'Другое' }).expect(200);
      await w.patch(w.vera.cookie, 'TKT-1', { priority: 'high' }).expect(200);
      await w.patch(w.vera.cookie, 'TKT-1', { assigneeId: vera }).expect(200);

      const rows = await historyRows(issueId!);
      expect(rows.map((row) => [row.type, row.actorId, row.payload])).toEqual([
        ['issue_created', await w.userId(w.anna.email), {}],
        ['issue_updated', vera, { field: 'title', from: 'Настроить CI', to: 'Другое' }],
        ['issue_updated', vera, { field: 'priority', from: 'medium', to: 'high' }],
        ['issue_updated', vera, { field: 'assignee', from: null, to: vera }],
      ]);
    });

    it('writes the snapshots of the epic and of the labels', async () => {
      const w = await patchWorld();
      const [issueId, epic] = await seed(w, task, { type: 'epic', title: 'Онбординг' });
      const backend = await w.label('backend');

      await w.patch(w.anna.cookie, 'TKT-1', { epicId: epic, labelIds: [backend.id] }).expect(200);

      const rows = (await historyRows(issueId!)).slice(1);
      expect(rows.map((row) => row.payload)).toEqual([
        { field: 'epic', from: null, to: { id: epic, key: 'TKT-2', title: 'Онбординг' } },
        {
          field: 'labels',
          added: [{ id: backend.id, name: 'backend', color: backend.color }],
          removed: [],
        },
      ]);
    });

    it('writes rows without values for the description and a checked criterion', async () => {
      const w = await patchWorld();
      const [issueId] = await seed(w, task);

      await w
        .patch(w.anna.cookie, 'TKT-1', {
          description: { type: 'doc', content: [] },
          acceptanceCriteria: [{ text: 'Есть тесты', done: false }],
        })
        .expect(200);
      await w
        .patch(w.anna.cookie, 'TKT-1', { acceptanceCriteria: [{ text: 'Есть тесты', done: true }] })
        .expect(200);

      const rows = (await historyRows(issueId!)).slice(1);
      expect(rows.map((row) => row.payload)).toEqual([
        { field: 'description' },
        { field: 'acceptanceCriteria' },
        { field: 'acceptanceCriteria' },
      ]);
    });

    it('writes no row when the same description comes again with its keys in another order', async () => {
      const w = await patchWorld();
      const [issueId] = await seed(w, task);
      const tiptapOrder = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
      };
      const sortedOrder = {
        content: [{ content: [{ text: 'x', type: 'text' }], type: 'paragraph' }],
        type: 'doc',
      };

      await w.patch(w.anna.cookie, 'TKT-1', { description: tiptapOrder }).expect(200);
      const before = await historyRows(issueId!);
      await w.patch(w.anna.cookie, 'TKT-1', { description: sortedOrder }).expect(200);
      await w.patch(w.anna.cookie, 'TKT-1', { description: tiptapOrder }).expect(200);

      expect(await historyRows(issueId!)).toHaveLength(before.length);
    });

    it('writes no new row after 400 EPIC_CANNOT_BE_ESTIMATED', async () => {
      const w = await patchWorld();
      const [issueId] = await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { priority: 'high', type: 'epic' }).expect(400);

      expect(await historyRows(issueId!)).toHaveLength(1);
    });

    it('writes no new row after 403 FORBIDDEN_PROJECT_ROLE', async () => {
      const w = await patchWorld();
      const [issueId] = await seed(w, task);

      await w.patch(w.dina.cookie, 'TKT-1', { priority: 'high' }).expect(403);

      expect(await historyRows(issueId!)).toHaveLength(1);
    });

    it('trims the new title', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { title: '  Настроить CI в GitHub  ' }).expect(200);

      expect((await w.read()).title).toBe('Настроить CI в GitHub');
    });

    it.each([
      ['an empty title', ''],
      ['a title of 256 characters', 'я'.repeat(256)],
    ])('answers 400 for %s and keeps the title', async (_name, title) => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { title }).expect(400);

      expect((await w.read()).title).toBe('Настроить CI');
    });

    it('accepts any status in any order', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);
      await w.patch(w.anna.cookie, 'TKT-1', { status: 'todo' }).expect(200);

      expect((await w.read()).status).toBe('todo');
    });

    it('clears the estimate', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { storyPoints: null }).expect(200);

      expect((await w.read()).storyPoints).toBeNull();
    });

    it.each([{ storyPoints: 4 }, { status: 'closed' }, { priority: 'critical' }])(
      'answers 400 for the value %j and keeps the issue',
      async (body) => {
        const w = await patchWorld();
        await seed(w, task);
        const before = await w.read();

        await w.patch(w.anna.cookie, 'TKT-1', body).expect(400);

        expect(await w.read()).toEqual(before);
      },
    );

    const link = (href: string) => ({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }],
        },
      ],
    });

    it('stores a description with a heading, a link and a checklist', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const description = {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Контекст' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'см. сайт',
                marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
              },
            ],
          },
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [
                  { type: 'paragraph', content: [{ type: 'text', text: 'Проверить логи' }] },
                ],
              },
            ],
          },
        ],
      };

      const res = await w.patch(w.anna.cookie, 'TKT-1', { description }).expect(200);

      expect(res.body.description).toEqual(description);
      expect((await w.read()).description).toEqual(description);
    });

    it.each([
      ['a javascript link', link('javascript:alert(1)')],
      ['an iframe node', { type: 'doc', content: [{ type: 'iframe' }] }],
      ['an HTML string', '<p>hi</p>'],
    ])('answers 400 for a description with %s and keeps the description', async (_name, doc) => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { description: doc }).expect(400);

      expect((await w.read()).description).toBeNull();
    });

    it('answers 400 for a description over 64 KB and keeps it', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const big = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'я'.repeat(40_000) }] }],
      };

      await w.patch(w.anna.cookie, 'TKT-1', { description: big }).expect(400);

      expect((await w.read()).description).toBeNull();
    });

    it('answers 400 for a deeply nested description and keeps it', async () => {
      const w = await patchWorld();
      await seed(w, task);
      let node: object = { type: 'paragraph', content: [{ type: 'text', text: 'глубоко' }] };
      for (let i = 0; i < 2000; i++) node = { type: 'blockquote', content: [node] };

      const res = await w
        .patch(w.anna.cookie, 'TKT-1', { description: { type: 'doc', content: [node] } })
        .expect(400);

      expect(res.body.message).toBe('Validation failed');
      expect(res.body.details).toEqual([expect.stringContaining('nested deeper')]);
      expect((await w.read()).description).toBeNull();
    });

    it('clears the description', async () => {
      const w = await patchWorld();
      await seed(w, task);
      await w.patch(w.anna.cookie, 'TKT-1', { description: link('https://a.co') }).expect(200);

      await w.patch(w.anna.cookie, 'TKT-1', { description: null }).expect(200);

      expect((await w.read()).description).toBeNull();
    });

    it('stores two acceptance criteria in order and then a changed check mark', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const first = [
        { text: 'Сборка зелёная', done: true },
        { text: 'Есть тесты', done: false },
      ];
      await w.patch(w.anna.cookie, 'TKT-1', { acceptanceCriteria: first }).expect(200);
      expect((await w.read()).acceptanceCriteria).toEqual(first);

      const second = [
        { text: 'Сборка зелёная', done: false },
        { text: 'Есть тесты', done: true },
      ];
      await w.patch(w.anna.cookie, 'TKT-1', { acceptanceCriteria: second }).expect(200);

      expect((await w.read()).acceptanceCriteria).toEqual(second);
    });

    it.each([
      ['a criterion of spaces', [{ text: '   ', done: false }]],
      ['a criterion of 501 characters', [{ text: 'я'.repeat(501), done: false }]],
      ['51 criteria', Array.from({ length: 51 }, () => ({ text: 'x', done: false }))],
    ])('answers 400 for %s and keeps the criteria', async (_name, acceptanceCriteria) => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { acceptanceCriteria }).expect(400);

      expect((await w.read()).acceptanceCriteria).toEqual([]);
    });

    it('answers 400 EPIC_CANNOT_BE_ESTIMATED when an issue with an estimate becomes an epic', async () => {
      const w = await patchWorld();
      await seed(w, task);

      const res = await w.patch(w.anna.cookie, 'TKT-1', { type: 'epic' }).expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_ESTIMATED');
      expect((await w.read()).type).toBe('task');
    });

    it('makes an issue an epic together with clearing its estimate', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.anna.cookie, 'TKT-1', { type: 'epic', storyPoints: null }).expect(200);

      expect(await w.read()).toMatchObject({ type: 'epic', storyPoints: null });
    });

    it('answers 400 EPIC_CANNOT_BE_ESTIMATED when an epic gets an estimate', async () => {
      const w = await patchWorld();
      await seed(w, task, { type: 'epic', title: 'Эпик' });

      const res = await w.patch(w.anna.cookie, 'TKT-2', { storyPoints: 5 }).expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_ESTIMATED');
    });

    it('answers 400 EPIC_CANNOT_HAVE_EPIC when an epic gets an epic', async () => {
      const w = await patchWorld();
      const [, , epic3] = await seed(
        w,
        task,
        { type: 'epic', title: 'Э2' },
        { type: 'epic', title: 'Э3' },
      );

      const res = await w.patch(w.anna.cookie, epic3!, { epicId: (await w.read('TKT-2')).id });

      expect(res.status).toBe(400);
      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_HAVE_EPIC');
    });

    it('answers 409 EPIC_HAS_CHILDREN when an epic with child issues changes its type', async () => {
      const w = await patchWorld();
      const [, epic] = await seed(w, task, { type: 'epic', title: 'Эпик' });
      await w.patch(w.anna.cookie, 'TKT-1', { epicId: epic }).expect(200);

      const res = await w.patch(w.anna.cookie, 'TKT-2', { type: 'story' }).expect(409);

      expect(errorOf(res.body).code).toBe('EPIC_HAS_CHILDREN');
      expect((await w.read('TKT-2')).type).toBe('epic');
    });

    it('links an issue to an epic and unlinks it', async () => {
      const w = await patchWorld();
      const [, epic] = await seed(w, task, { type: 'epic', title: 'Онбординг' });

      const res = await w.patch(w.anna.cookie, 'TKT-1', { epicId: epic }).expect(200);
      expect(res.body.epic).toEqual({ id: epic, key: 'TKT-2', title: 'Онбординг' });

      await w.patch(w.anna.cookie, 'TKT-1', { epicId: null }).expect(200);
      expect((await w.read()).epic).toBeNull();
    });

    it('answers 400 EPIC_NOT_FOUND for a story, an unknown id and an epic of another project', async () => {
      const w = await patchWorld();
      const [, story] = await seed(w, task, { type: 'story', title: 'История' });
      const web = await w.create(w.anna.cookie, { type: 'epic', title: 'Веб' }, 'WEB').expect(201);

      for (const epicId of [story, '0198a7a0-0000-7000-8000-000000000000', web.body.id]) {
        const res = await w.patch(w.anna.cookie, 'TKT-1', { epicId }).expect(400);
        expect(errorOf(res.body).code).toBe('EPIC_NOT_FOUND');
      }
      expect((await w.read()).epic).toBeNull();
    });

    it('assigns a Member of the project and returns the name', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const vera = await w.userId(w.vera.email);

      const res = await w.patch(w.anna.cookie, 'TKT-1', { assigneeId: vera }).expect(200);

      expect(res.body.assignee).toMatchObject({ userId: vera, name: 'Вера' });
      expect((await w.read()).assignee?.name).toBe('Вера');
    });

    it('clears the assignee', async () => {
      const w = await patchWorld();
      await seed(w, task);
      await w
        .patch(w.anna.cookie, 'TKT-1', { assigneeId: await w.userId(w.vera.email) })
        .expect(200);

      await w.patch(w.anna.cookie, 'TKT-1', { assigneeId: null }).expect(200);

      expect((await w.read()).assignee).toBeNull();
    });

    it.each([
      ['a Viewer of the project', 'dina'],
      ['an Owner outside the project', 'boris'],
      ['a user of another organization', 'oleg'],
    ] as const)('answers 400 ASSIGNEE_NOT_ELIGIBLE for %s', async (_name, who) => {
      const w = await patchWorld();
      await seed(w, task);

      const res = await w
        .patch(w.anna.cookie, 'TKT-1', { assigneeId: await w.userId(w[who].email) })
        .expect(400);

      expect(errorOf(res.body).code).toBe('ASSIGNEE_NOT_ELIGIBLE');
      expect((await w.read()).assignee).toBeNull();
    });

    it('sets two labels, then clears them', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const backend = await w.label('backend');
      const urgent = await w.label('срочно');

      await w.patch(w.anna.cookie, 'TKT-1', { labelIds: [backend.id, urgent.id] }).expect(200);
      expect((await w.read()).labels).toEqual([backend, urgent]);

      await w.patch(w.anna.cookie, 'TKT-1', { labelIds: [] }).expect(200);
      expect((await w.read()).labels).toEqual([]);
    });

    it('answers 400 LABEL_NOT_FOUND for a label of another project and keeps the labels', async () => {
      const w = await patchWorld();
      await seed(w, task);
      const backend = await w.label('backend');
      await w.patch(w.anna.cookie, 'TKT-1', { labelIds: [backend.id] }).expect(200);
      const design = await w.label('design', 'WEB');

      const res = await w.patch(w.anna.cookie, 'TKT-1', { labelIds: [design.id] }).expect(400);

      expect(errorOf(res.body).code).toBe('LABEL_NOT_FOUND');
      expect((await w.read()).labels).toEqual([backend]);
    });

    it('lets a Member change the status', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.vera.cookie, 'TKT-1', { status: 'in_progress' }).expect(200);

      expect((await w.read()).status).toBe('in_progress');
    });

    it('lets an Owner outside the project change the priority', async () => {
      const w = await patchWorld();
      await seed(w, task);

      await w.patch(w.boris.cookie, 'TKT-1', { priority: 'low' }).expect(200);

      expect((await w.read()).priority).toBe('low');
    });

    it.each([
      ['an implicit Viewer', 'igor'],
      ['an explicit Viewer', 'dina'],
    ] as const)(
      'answers 403 FORBIDDEN_PROJECT_ROLE for %s and keeps the title',
      async (_n, who) => {
        const w = await patchWorld();
        await seed(w, task);

        const res = await w.patch(w[who].cookie, 'TKT-1', { title: 'Другое' }).expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect((await w.read()).title).toBe('Настроить CI');
      },
    );

    it('answers 404 ISSUE_NOT_FOUND for an unknown issue', async () => {
      const w = await patchWorld();

      const res = await w.patch(w.anna.cookie, 'TKT-9', { priority: 'low' }).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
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

    it('adds no history row for a move', async () => {
      const w = await world();
      const [t1, t2] = await seed(w, 3);
      const before = await activityCount(w.org.id);

      await move(w, w.anna.cookie, t1!, { afterIssueId: t2 }).expect(204);

      expect(await activityCount(w.org.id)).toBe(before);
    });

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
