import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  issueDetailSchema,
  issueSummarySchema,
  type ISSUE_TYPES,
} from '@takt/contracts';
import type { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { newId } from '../../../shared/domain/id.js';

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
  sprint: { id: string; number: number; name: string; status: string } | null;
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

  /** Plans a sprint through the API and writes `sprint_id` of the issues directly: no route moves them yet. */
  const planSprintWith = async (
    w: { org: { id: string }; anna: { cookie: string[] } },
    name: string,
    ...numbers: number[]
  ) => {
    const created = await kit
      .send('post', `/api/organizations/${w.org.id}/projects/TKT/sprints`, w.anna.cookie)
      .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(201);
    await kit.prisma.issue.updateMany({
      where: { organizationId: w.org.id, project: { key: 'TKT' }, number: { in: numbers } },
      data: { sprintId: created.body.id },
    });
    return created.body.id as string;
  };

  /** Plans a sprint with the issues, as `planSprintWith` does, and starts it through the API. */
  const startSprintWith = async (
    w: { org: { id: string }; anna: { cookie: string[] } },
    name: string,
    ...numbers: number[]
  ) => {
    const sprintId = await planSprintWith(w, name, ...numbers);
    await kit
      .send(
        'post',
        `/api/organizations/${w.org.id}/projects/TKT/sprints/${sprintId}/start`,
        w.anna.cookie,
      )
      .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(200);
    return sprintId;
  };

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
        velocity: null,
        velocitySprints: 0,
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

    describe('sprint sections', () => {
      const planSprint = (
        w: Awaited<ReturnType<typeof world>>,
        key: string,
        name: string,
        startDate: string,
        endDate: string,
      ) =>
        kit
          .send('post', `/api/organizations/${w.org.id}/projects/${key}/sprints`, w.anna.cookie)
          .send({ name, startDate, endDate })
          .expect(201);

      it('shows a planned sprint with its data and no issues before the backlog section', async () => {
        const w = await world();
        const created = await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');

        const res = await w.backlog(w.anna.cookie).expect(200);

        const { sections } = backlogResponseSchema.parse(res.body);
        expect(sections).toEqual([
          {
            kind: 'sprint',
            sprint: {
              id: created.body.id,
              number: 1,
              name: 'Спринт 1',
              status: 'planned',
              goal: null,
              committedPoints: null,
              startDate: '2027-01-04',
              endDate: '2027-01-17',
            },
            issues: [],
          },
          { kind: 'backlog', issues: [] },
        ]);
      });

      it('orders the sprints by start date and keeps the issues in the backlog section', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'task', title: 'X' }).expect(201);
        await planSprint(w, 'TKT', 'Спринт 1', '2027-01-18', '2027-01-31');
        await planSprint(w, 'TKT', 'Спринт 2', '2027-01-04', '2027-01-17');

        const res = await w.backlog(w.anna.cookie).expect(200);

        const { sections } = backlogResponseSchema.parse(res.body);
        expect(sections.map((section) => section.kind)).toEqual(['sprint', 'sprint', 'backlog']);
        expect(
          sections.map((section) => (section.kind === 'sprint' ? section.sprint.name : null)),
        ).toEqual(['Спринт 2', 'Спринт 1', null]);
        expect(sections[2]?.issues.map((issue) => issue.key)).toEqual(['TKT-1']);
      });

      it('ignores the sprints of another project', async () => {
        const w = await world();
        await planSprint(w, 'WEB', 'Спринт 1', '2027-01-04', '2027-01-17');

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body)).toEqual({
          velocity: null,
          velocitySprints: 0,
          sections: [{ kind: 'backlog', issues: [] }],
        });
      });

      /** Moves issues into a sprint by writing the column: there is no route for it yet. */
      const putInSprint = async (
        w: Awaited<ReturnType<typeof world>>,
        sprintId: string,
        ...numbers: number[]
      ) => {
        await kit.prisma.issue.updateMany({
          where: { organizationId: w.org.id, project: { key: 'TKT' }, number: { in: numbers } },
          data: { sprintId },
        });
      };

      it('lists the issues of a sprint in rank order and only the others in the backlog section', async () => {
        const w = await world();
        for (const title of ['A', 'B', 'C']) {
          await w.create(w.anna.cookie, { type: 'task', title }).expect(201);
        }
        const created = await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');
        await putInSprint(w, created.body.id, 1, 3);

        const res = await w.backlog(w.anna.cookie).expect(200);

        const { sections } = backlogResponseSchema.parse(res.body);
        expect(sections[0]?.issues.map((issue) => issue.key)).toEqual(['TKT-1', 'TKT-3']);
        expect(sections[1]?.issues.map((issue) => issue.key)).toEqual(['TKT-2']);
        expect(sections[0]?.issues[0]).not.toHaveProperty('sprintId');
      });

      it('leaves a deleted issue out of its sprint section', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'task', title: 'A' }).expect(201);
        const created = await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');
        await putInSprint(w, created.body.id, 1);
        await kit.send('delete', `${w.issuesUrl()}/TKT-1`, w.anna.cookie).expect(204);

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body).sections[0]?.issues).toEqual([]);
      });

      /** Writes a completed sprint directly: there is no API to complete a sprint yet. */
      const completedSprint = async (
        w: Awaited<ReturnType<typeof world>>,
        key: string,
        completedPoints: number,
        number = 1,
      ) => {
        const project = await kit.prisma.project.findFirstOrThrow({
          where: { organizationId: w.org.id, key },
        });
        return kit.prisma.sprint.create({
          data: {
            id: newId(),
            organizationId: w.org.id,
            projectId: project.id,
            number,
            name: 'Готовый',
            status: 'completed',
            startDate: new Date('2026-12-01'),
            endDate: new Date('2026-12-14'),
            completedAt: new Date('2026-12-14T12:00:00Z'),
            completedPoints,
          },
        });
      };

      it('shows no section for a completed sprint and keeps its issues out of the backlog section', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'task', title: 'A' }).expect(201);
        await w.create(w.anna.cookie, { type: 'task', title: 'B' }).expect(201);
        const done = await completedSprint(w, 'TKT', 20);
        await putInSprint(w, done.id, 1);

        const res = await w.backlog(w.anna.cookie).expect(200);

        const { sections } = backlogResponseSchema.parse(res.body);
        expect(sections.map((section) => section.kind)).toEqual(['backlog']);
        expect(sections[0]?.issues.map((issue) => issue.key)).toEqual(['TKT-2']);
      });

      it('shows the started sprint first with its goal, new dates and commitment, then the planned one', async () => {
        const w = await world();
        const first = await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');
        await planSprint(w, 'TKT', 'Спринт 2', '2027-01-18', '2027-01-31');
        for (const [title, storyPoints] of [
          ['A', 3],
          ['B', 5],
          ['C', 2],
        ] as const) {
          const res = await w.create(w.anna.cookie, { type: 'task', title, storyPoints });
          if (title !== 'C') {
            await kit
              .send(
                'put',
                `${w.issuesUrl()}/${issueSummarySchema.parse(res.body).id}/backlog-position`,
                w.anna.cookie,
              )
              .send({ sprintId: first.body.id, afterIssueId: null })
              .expect(204);
          }
        }
        await kit
          .send(
            'post',
            `/api/organizations/${w.org.id}/projects/TKT/sprints/${first.body.id}/start`,
            w.anna.cookie,
          )
          .send({ goal: 'Запустить вход', startDate: '2027-02-01', endDate: '2027-02-14' })
          .expect(200);

        const res = await w.backlog(w.anna.cookie).expect(200);

        const { sections } = backlogResponseSchema.parse(res.body);
        expect(sections.map((section) => section.kind)).toEqual(['sprint', 'sprint', 'backlog']);
        const [active, planned, backlog] = sections;
        expect(active).toMatchObject({
          sprint: {
            name: 'Спринт 1',
            status: 'active',
            goal: 'Запустить вход',
            committedPoints: 8,
            startDate: '2027-02-01',
            endDate: '2027-02-14',
          },
        });
        expect(active?.issues).toHaveLength(2);
        expect(planned).toMatchObject({ sprint: { name: 'Спринт 2', status: 'planned' } });
        expect(backlog?.issues.map((issue) => issue.key)).toEqual(['TKT-3']);
      });

      it('has no velocity without a completed sprint', async () => {
        const w = await world();
        await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body)).toMatchObject({
          velocity: null,
          velocitySprints: 0,
        });
      });

      it('has the velocity of one completed sprint', async () => {
        const w = await world();
        await completedSprint(w, 'TKT', 20);

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body)).toMatchObject({
          velocity: 20,
          velocitySprints: 1,
        });
      });

      it('counts only three of four completed sprints in the velocity', async () => {
        const w = await world();
        // The helper gives all sprints one completion time, so the higher numbers are the latest.
        for (const [number, points] of [10, 20, 21, 22].entries()) {
          await completedSprint(w, 'TKT', points, number + 1);
        }

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body)).toMatchObject({
          velocity: 21,
          velocitySprints: 3,
        });
      });

      it('ignores the completed sprints of another project in the velocity', async () => {
        const w = await world();
        await completedSprint(w, 'WEB', 40);

        const res = await w.backlog(w.anna.cookie).expect(200);

        expect(backlogResponseSchema.parse(res.body).velocity).toBeNull();
      });

      it('shows the sprint sections to an implicit Viewer', async () => {
        const w = await world();
        await planSprint(w, 'TKT', 'Спринт 1', '2027-01-04', '2027-01-17');

        const res = await w.backlog(w.vera.cookie).expect(200);

        expect(res.body.sections.map((section: { kind: string }) => section.kind)).toEqual([
          'sprint',
          'backlog',
        ]);
      });
    });

    describe('assignee, epic, labels and readiness', () => {
      const description = { type: 'doc', content: [] };
      const criteria = [{ text: 'Есть тесты', done: false }];
      const patch = (w: Awaited<ReturnType<typeof world>>, ref: string, body: object) =>
        kit.send('patch', `${w.issuesUrl()}/${ref}`, w.anna.cookie).send(body);
      const issuesOf = async (w: Awaited<ReturnType<typeof world>>) =>
        backlogResponseSchema.parse((await w.backlog(w.anna.cookie).expect(200)).body).sections[0]!
          .issues;

      it('shows the assignee, the epic and both labels of TKT-2 and empty values for TKT-3', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'epic', title: 'Эпик' }).expect(201);
        await w.create(w.anna.cookie, { type: 'task', title: 'Полная' }).expect(201);
        await w.create(w.anna.cookie, { type: 'task', title: 'Пустая' }).expect(201);
        await kit
          .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
          .send({ membershipId: await kit.membershipIdOf(w.org.id, w.vera.email), role: 'member' })
          .expect(201);
        const labels: string[] = [];
        for (const name of ['backend', 'срочно']) {
          const res = await kit
            .send('post', `/api/organizations/${w.org.id}/projects/TKT/labels`, w.anna.cookie)
            .send({ name })
            .expect(201);
          labels.push(res.body.id);
        }
        const epic = await kit.prisma.issue.findFirstOrThrow({
          where: { organizationId: w.org.id, number: 1 },
        });
        const vera = await userIdOf(w.vera.email);
        await patch(w, 'TKT-2', { assigneeId: vera, epicId: epic.id, labelIds: labels }).expect(
          200,
        );

        const issues = await issuesOf(w);

        expect(issues[1]).toMatchObject({
          key: 'TKT-2',
          assigneeId: vera,
          epicId: epic.id,
          labelIds: labels.toSorted(),
        });
        expect(issues[2]).toMatchObject({
          key: 'TKT-3',
          assigneeId: null,
          epicId: null,
          labelIds: [],
        });
      });

      it('marks a ready issue, then clears the mark with the description, then restores it', async () => {
        const w = await world();
        await w
          .create(w.anna.cookie, { type: 'task', title: 'Готовая', storyPoints: 3 })
          .expect(201);
        await patch(w, 'TKT-1', { description, acceptanceCriteria: criteria }).expect(200);
        await w
          .create(w.anna.cookie, { type: 'task', title: 'Без критериев', storyPoints: 2 })
          .expect(201);
        expect((await issuesOf(w)).map((issue) => issue.ready)).toEqual([true, false]);
        expect(Object.keys((await issuesOf(w))[0]!)).not.toContain('hasDescription');

        await patch(w, 'TKT-1', { description: null }).expect(200);
        expect((await issuesOf(w))[0]!.ready).toBe(false);

        await patch(w, 'TKT-1', { description }).expect(200);
        expect((await issuesOf(w))[0]!.ready).toBe(true);
      });

      it('turns ready after the first acceptance criterion is added', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'task', title: 'Почти', storyPoints: 3 }).expect(201);
        await patch(w, 'TKT-1', { description }).expect(200);
        expect((await issuesOf(w))[0]!.ready).toBe(false);

        await patch(w, 'TKT-1', { acceptanceCriteria: criteria }).expect(200);

        expect((await issuesOf(w))[0]!.ready).toBe(true);
      });

      it('never marks an epic as ready', async () => {
        const w = await world();
        await w.create(w.anna.cookie, { type: 'epic', title: 'Эпик' }).expect(201);
        await patch(w, 'TKT-1', { description, acceptanceCriteria: criteria }).expect(200);

        expect((await issuesOf(w))[0]!.ready).toBe(false);
      });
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
  describe('blocker in reads', () => {
    /** Blocks TKT-2 by TKT-1 with a write to the database, as the blocking routes do not exist yet. */
    const blockedWorld = async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'API' }).expect(201);
      await w.create(w.anna.cookie, { type: 'task', title: 'Клиент' }).expect(201);
      await w.create(w.anna.cookie, { type: 'task', title: 'Другое' }).expect(201);
      const rows = await kit.prisma.issue.findMany({
        where: { organizationId: w.org.id },
        orderBy: { number: 'asc' },
      });
      await kit.prisma.issue.update({
        where: { id: rows[1]!.id },
        data: { isBlocked: true, blockedReason: 'Ждём API', blockedByIssueId: rows[0]!.id },
      });
      await kit.prisma.issue.update({
        where: { id: rows[2]!.id },
        data: { isBlocked: true, blockedReason: 'Без ссылки' },
      });
      return w;
    };

    it('shows the reason and the blocking issue in the backlog and null for the others', async () => {
      const w = await blockedWorld();

      const res = await w.backlog(w.anna.cookie).expect(200);

      const { issues } = backlogResponseSchema.parse(res.body).sections[0]!;
      expect(issues.map((issue) => issue.blocker)).toEqual([
        null,
        {
          reason: 'Ждём API',
          blockingIssue: { id: expect.any(String), key: 'TKT-1', title: 'API' },
        },
        { reason: 'Без ссылки', blockingIssue: null },
      ]);
    });

    it('shows the reason and the blocking issue in the issue card', async () => {
      const w = await blockedWorld();

      const blocked = await kit
        .send('get', `${w.issuesUrl('TKT')}/TKT-2`, w.anna.cookie)
        .expect(200);
      const free = await kit.send('get', `${w.issuesUrl('TKT')}/TKT-1`, w.anna.cookie).expect(200);

      expect(blocked.body.blocker).toEqual({
        reason: 'Ждём API',
        blockingIssue: { id: expect.any(String), key: 'TKT-1', title: 'API' },
      });
      expect(free.body.blocker).toBeNull();
    });
  });

  describe('PUT and DELETE /issues/:issueRef/blocker', () => {
    const blockerUrl = (w: Awaited<ReturnType<typeof world>>, ref: string, key = 'TKT') =>
      `${w.issuesUrl(key)}/${ref}/blocker`;
    const put = (
      w: Awaited<ReturnType<typeof world>>,
      cookie: string[],
      ref: string,
      body: object,
    ) => kit.send('put', blockerUrl(w, ref), cookie).send(body);
    const remove = (w: Awaited<ReturnType<typeof world>>, cookie: string[], ref: string) =>
      kit.send('delete', blockerUrl(w, ref), cookie);
    const twoIssues = async () => {
      const w = await world();
      const first = await w.create(w.anna.cookie, { type: 'task', title: 'API' }).expect(201);
      const second = await w.create(w.anna.cookie, { type: 'task', title: 'Клиент' }).expect(201);
      return { w, first: first.body.id as string, second: second.body.id as string };
    };

    it('blocks an issue with a reason and shows the blocking issue', async () => {
      const { w, first, second } = await twoIssues();

      const res = await put(w, w.anna.cookie, 'TKT-2', {
        reason: '  Ждём API  ',
        blockingIssueId: first,
      }).expect(200);

      const card = parseCard(res.body) as Card & { blocker: unknown };
      expect(card.blocker).toEqual({
        reason: 'Ждём API',
        blockingIssue: { id: first, key: 'TKT-1', title: 'API' },
      });
      const rows = await historyRows(second);
      expect(rows.map((row) => row.type)).toEqual(['issue_created', 'issue_blocked']);
      expect(rows[1]).toMatchObject({
        actorId: await userIdOf(w.anna.email),
        payload: {
          reason: 'Ждём API',
          blockingIssue: { id: first, key: 'TKT-1', title: 'API' },
        },
      });
    });

    it('blocks an issue without a blocking issue and keeps its status', async () => {
      const { w } = await twoIssues();

      const res = await put(w, w.anna.cookie, 'TKT-1', {
        reason: 'Ждём доступ',
        blockingIssueId: null,
      }).expect(200);

      expect(res.body).toMatchObject({
        status: 'backlog',
        blocker: { reason: 'Ждём доступ', blockingIssue: null },
      });
    });

    it('lets a Member of the project and an Owner outside the project block an issue', async () => {
      const { w } = await twoIssues();

      const byMember = await put(w, w.gleb.cookie, 'TKT-1', {
        reason: 'Глеб',
        blockingIssueId: null,
      }).expect(200);
      const byOwner = await put(w, w.boris.cookie, 'TKT-2', {
        reason: 'Борис',
        blockingIssueId: null,
      }).expect(200);

      expect(byMember.body.blocker.reason).toBe('Глеб');
      expect(byOwner.body.blocker.reason).toBe('Борис');
    });

    it('replaces the reason and writes a second event', async () => {
      const { w, first, second } = await twoIssues();
      await put(w, w.anna.cookie, 'TKT-2', { reason: 'Старая', blockingIssueId: first }).expect(
        200,
      );

      const res = await put(w, w.anna.cookie, 'TKT-2', {
        reason: 'Новая',
        blockingIssueId: first,
      }).expect(200);

      expect(res.body.blocker.reason).toBe('Новая');
      expect((await historyRows(second)).map((row) => row.type)).toEqual([
        'issue_created',
        'issue_blocked',
        'issue_blocked',
      ]);
    });

    it('writes no event when the same block is set again', async () => {
      const { w, second } = await twoIssues();
      const body = { reason: 'Ждём', blockingIssueId: null };
      await put(w, w.anna.cookie, 'TKT-2', body).expect(200);

      await put(w, w.anna.cookie, 'TKT-2', body).expect(200);

      expect(await historyRows(second)).toHaveLength(2);
    });

    it.each([
      ['spaces', '   '],
      ['501 characters', 'а'.repeat(501)],
    ])('answers 400 for a reason of %s and keeps the issue unblocked', async (_name, reason) => {
      const { w, second } = await twoIssues();

      await put(w, w.anna.cookie, 'TKT-2', { reason, blockingIssueId: null }).expect(400);

      expect((await kit.prisma.issue.findUniqueOrThrow({ where: { id: second } })).isBlocked).toBe(
        false,
      );
      expect(await historyRows(second)).toHaveLength(1);
    });

    it('answers 400 BLOCKING_ISSUE_NOT_FOUND for an issue of another project, itself, or an unknown id', async () => {
      const { w, second } = await twoIssues();
      const web = await w.create(w.anna.cookie, { type: 'task', title: 'Веб' }, 'WEB').expect(201);

      for (const blockingIssueId of [web.body.id, second, '0198a3c2-0000-7000-8000-000000000000']) {
        const res = await put(w, w.anna.cookie, 'TKT-2', {
          reason: 'Ждём',
          blockingIssueId,
        }).expect(400);
        expect(errorOf(res.body).code).toBe('BLOCKING_ISSUE_NOT_FOUND');
      }
      expect((await kit.prisma.issue.findUniqueOrThrow({ where: { id: second } })).isBlocked).toBe(
        false,
      );
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE for an implicit Viewer and changes nothing', async () => {
      const { w, second } = await twoIssues();

      const res = await put(w, w.vera.cookie, 'TKT-2', {
        reason: 'Ждём',
        blockingIssueId: null,
      }).expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await historyRows(second)).toHaveLength(1);
    });

    it('answers 404 ISSUE_NOT_FOUND for an issue that does not exist', async () => {
      const { w } = await twoIssues();

      const res = await put(w, w.anna.cookie, 'TKT-99', {
        reason: 'Ждём',
        blockingIssueId: null,
      }).expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('keeps the block when the blocking issue goes to done', async () => {
      const { w, first } = await twoIssues();
      await put(w, w.anna.cookie, 'TKT-2', { reason: 'Ждём', blockingIssueId: first }).expect(200);

      await kit
        .send('patch', `${w.issuesUrl()}/TKT-1`, w.anna.cookie)
        .send({ status: 'done' })
        .expect(200);

      const res = await kit.send('get', `${w.issuesUrl()}/TKT-2`, w.anna.cookie).expect(200);
      expect(res.body.blocker).toMatchObject({ reason: 'Ждём', blockingIssue: { key: 'TKT-1' } });
    });

    it('removes the block and writes an event with the author', async () => {
      const { w, second } = await twoIssues();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, w.vera.email), role: 'member' })
        .expect(201);
      await put(w, w.anna.cookie, 'TKT-2', { reason: 'Ждём', blockingIssueId: null }).expect(200);

      const res = await remove(w, w.vera.cookie, 'TKT-2').expect(200);

      expect(res.body.blocker).toBeNull();
      const rows = await historyRows(second);
      expect(rows.map((row) => row.type)).toEqual([
        'issue_created',
        'issue_blocked',
        'issue_unblocked',
      ]);
      expect(rows[2]).toMatchObject({ actorId: await userIdOf(w.vera.email), payload: {} });
      const row = await kit.prisma.issue.findUniqueOrThrow({ where: { id: second } });
      expect(row).toMatchObject({ isBlocked: false, blockedReason: null, blockedByIssueId: null });
    });

    it('answers 200 and writes no event for an issue that is not blocked', async () => {
      const { w, second } = await twoIssues();

      const res = await remove(w, w.anna.cookie, 'TKT-2').expect(200);

      expect(res.body.blocker).toBeNull();
      expect(await historyRows(second)).toHaveLength(1);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an implicit Viewer who removes the block', async () => {
      const { w } = await twoIssues();
      await put(w, w.anna.cookie, 'TKT-2', { reason: 'Ждём', blockingIssueId: null }).expect(200);

      const res = await remove(w, w.vera.cookie, 'TKT-2').expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      const card = await kit.send('get', `${w.issuesUrl()}/TKT-2`, w.anna.cookie).expect(200);
      expect(card.body.blocker).not.toBeNull();
    });
  });

  describe('DELETE /issues/:issueRef', () => {
    const remove = (w: Awaited<ReturnType<typeof world>>, cookie: string[], ref: string) =>
      kit.send('delete', `${w.issuesUrl()}/${ref}`, cookie);
    const addVeraToProject = async (w: Awaited<ReturnType<typeof world>>) =>
      kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, w.vera.email), role: 'member' })
        .expect(201);
    const seed = async (w: Awaited<ReturnType<typeof world>>, bodies: object[]) => {
      const ids: string[] = [];
      for (const body of bodies) {
        ids.push((await w.create(w.anna.cookie, body).expect(201)).body.id as string);
      }
      return ids;
    };
    const backlogOf = async (w: Awaited<ReturnType<typeof world>>) =>
      backlogResponseSchema.parse((await w.backlog(w.anna.cookie).expect(200)).body).sections[0]!
        .issues;
    const doc = (text: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });

    it('answers 204 for a Member, removes the issue from the backlog and its estimate from the sum', async () => {
      const w = await world();
      await seed(w, [
        { type: 'task', title: 'Первая', storyPoints: 3 },
        { type: 'task', title: 'Вторая', storyPoints: 5 },
      ]);
      await addVeraToProject(w);

      await remove(w, w.vera.cookie, 'TKT-1').expect(204);

      const issues = await backlogOf(w);
      expect(issues.map((issue) => issue.key)).toEqual(['TKT-2']);
      expect(issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0)).toBe(5);
    });

    it('writes an issue_deleted row with the author', async () => {
      const w = await world();
      const [first] = await seed(w, [{ type: 'task', title: 'Первая' }]);
      await addVeraToProject(w);

      await remove(w, w.vera.cookie, 'TKT-1').expect(204);

      const rows = await historyRows(first!);
      expect(rows.map((row) => row.type)).toEqual(['issue_created', 'issue_deleted']);
      expect(rows[1]).toMatchObject({ actorId: await userIdOf(w.vera.email), payload: {} });
    });

    it('removes an issue of the active sprint from its scope with the estimate and the author', async () => {
      const w = await world();
      const [first] = await seed(w, [{ type: 'task', title: 'Первая', storyPoints: 3 }]);
      const sprintId = await startSprintWith(w, 'Спринт 1', 1);
      await addVeraToProject(w);

      await remove(w, w.vera.cookie, 'TKT-1').expect(204);

      const link = await kit.prisma.sprintIssue.findUniqueOrThrow({
        where: { sprintId_issueId: { sprintId, issueId: first! } },
      });
      expect(link.removedAt).not.toBeNull();
      expect(link.outcome).toBe('removed');
      expect(await kit.prisma.sprintScopeChange.findMany({ where: { sprintId } })).toMatchObject([
        {
          issueId: first,
          kind: 'removed',
          pointsBefore: 3,
          pointsAfter: null,
          actorId: await userIdOf(w.vera.email),
        },
      ]);
      expect((await historyRows(first!)).map((row) => row.type)).toEqual([
        'issue_created',
        'issue_deleted',
      ]);
    });

    it('leaves the scope of the active sprint as it was after a Viewer is refused', async () => {
      const w = await world();
      const [first] = await seed(w, [{ type: 'task', title: 'Первая', storyPoints: 3 }]);
      const sprintId = await startSprintWith(w, 'Спринт 1', 1);

      await remove(w, w.dina.cookie, 'TKT-1').expect(403);

      const link = await kit.prisma.sprintIssue.findUniqueOrThrow({
        where: { sprintId_issueId: { sprintId, issueId: first! } },
      });
      expect(link).toMatchObject({ removedAt: null, outcome: null });
      expect(await kit.prisma.sprintScopeChange.count({ where: { sprintId } })).toBe(0);
    });

    it('lets an Owner outside the project delete an issue', async () => {
      const w = await world();
      await seed(w, [{ type: 'task', title: 'Первая' }]);

      await remove(w, w.boris.cookie, 'TKT-1').expect(204);

      expect(await backlogOf(w)).toEqual([]);
    });

    it.each(['vera', 'dina'] as const)(
      'answers 403 FORBIDDEN_PROJECT_ROLE for the Viewer %s and writes no history row',
      async (name) => {
        const w = await world();
        const [first] = await seed(w, [{ type: 'task', title: 'Первая' }]);

        const res = await remove(w, w[name].cookie, 'TKT-1').expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect(await backlogOf(w)).toHaveLength(1);
        expect(await historyRows(first!)).toHaveLength(1);
      },
    );

    it('answers 404 ISSUE_NOT_FOUND for an issue that does not exist and for a second deletion', async () => {
      const w = await world();
      await seed(w, [{ type: 'task', title: 'Первая' }]);
      await remove(w, w.anna.cookie, 'TKT-1').expect(204);

      for (const ref of ['TKT-1', 'TKT-99']) {
        const res = await remove(w, w.anna.cookie, ref).expect(404);
        expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
    });

    it('answers 404 ISSUE_NOT_FOUND by key and by UUID for a deleted issue', async () => {
      const w = await world();
      const [first] = await seed(w, [{ type: 'task', title: 'Первая' }]);
      await remove(w, w.anna.cookie, 'TKT-1').expect(204);

      for (const ref of ['TKT-1', first!]) {
        const res = await kit.send('get', `${w.issuesUrl()}/${ref}`, w.anna.cookie).expect(404);
        expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
    });

    it('answers 404 ISSUE_NOT_FOUND for every action on a deleted issue', async () => {
      const w = await world();
      await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'task', title: 'Вторая' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-1').expect(204);
      const url = `${w.issuesUrl()}/TKT-1`;

      const responses = [
        await kit.send('patch', url, w.anna.cookie).send({ priority: 'high' }),
        await kit.send('get', `${url}/history`, w.anna.cookie),
        await kit.send('get', `${url}/comments`, w.anna.cookie),
        await kit.send('post', `${url}/comments`, w.anna.cookie).send({ body: doc('Привет') }),
        await kit
          .send('put', `${url}/blocker`, w.anna.cookie)
          .send({ reason: 'Ждём', blockingIssueId: null }),
        await kit.send('delete', `${url}/blocker`, w.anna.cookie),
      ];

      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
    });

    it('answers 404 ISSUE_NOT_FOUND when a deleted issue is moved', async () => {
      const w = await world();
      const [first] = await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'task', title: 'Вторая' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-1').expect(204);

      const res = await kit
        .send('put', `${w.issuesUrl()}/${first}/backlog-position`, w.anna.cookie)
        .send({ afterIssueId: null })
        .expect(404);

      expect(errorOf(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 400 EPIC_NOT_FOUND for a deleted epic', async () => {
      const w = await world();
      const [, epic] = await seed(w, [
        { type: 'task', title: 'Задача' },
        { type: 'epic', title: 'Эпик' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-2').expect(204);

      const res = await kit
        .send('patch', `${w.issuesUrl()}/TKT-1`, w.anna.cookie)
        .send({ epicId: epic })
        .expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_NOT_FOUND');
    });

    it('answers 404 ANCHOR_ISSUE_NOT_FOUND for a deleted anchor', async () => {
      const w = await world();
      const [first, , third] = await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'task', title: 'Вторая' },
        { type: 'task', title: 'Третья' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-1').expect(204);

      const res = await kit
        .send('put', `${w.issuesUrl()}/${third}/backlog-position`, w.anna.cookie)
        .send({ afterIssueId: first })
        .expect(404);

      expect(errorOf(res.body).code).toBe('ANCHOR_ISSUE_NOT_FOUND');
    });

    it('answers 400 BLOCKING_ISSUE_NOT_FOUND for a deleted blocking issue', async () => {
      const w = await world();
      const [first, second] = await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'task', title: 'Вторая' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-2').expect(204);

      const res = await kit
        .send('put', `${w.issuesUrl()}/${first}/blocker`, w.anna.cookie)
        .send({ reason: 'Ждём', blockingIssueId: second })
        .expect(400);

      expect(errorOf(res.body).code).toBe('BLOCKING_ISSUE_NOT_FOUND');
    });

    it('does not reuse the number of the deleted last issue and puts the new issue last', async () => {
      const w = await world();
      await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'task', title: 'Вторая' },
        { type: 'task', title: 'Третья' },
      ]);
      await remove(w, w.anna.cookie, 'TKT-3').expect(204);

      const created = await w.create(w.anna.cookie, { type: 'task', title: 'Новая' }).expect(201);

      expect(created.body.key).toBe('TKT-4');
      expect((await backlogOf(w)).map((issue) => issue.key)).toEqual(['TKT-1', 'TKT-2', 'TKT-4']);
    });

    it('keeps the children of a deleted epic in place without the epic and writes their history', async () => {
      const w = await world();
      const [first, epic, third] = await seed(w, [
        { type: 'task', title: 'Первая' },
        { type: 'epic', title: 'Онбординг' },
        { type: 'task', title: 'Третья' },
      ]);
      for (const ref of ['TKT-1', 'TKT-3']) {
        await kit
          .send('patch', `${w.issuesUrl()}/${ref}`, w.anna.cookie)
          .send({ epicId: epic })
          .expect(200);
      }

      await remove(w, w.anna.cookie, 'TKT-2').expect(204);

      const issues = await backlogOf(w);
      expect(issues.map((issue) => issue.key)).toEqual(['TKT-1', 'TKT-3']);
      for (const ref of ['TKT-1', 'TKT-3']) {
        const card = await kit.send('get', `${w.issuesUrl()}/${ref}`, w.anna.cookie).expect(200);
        expect(card.body.epic).toBeNull();
      }
      for (const id of [first!, third!]) {
        const last = (await historyRows(id)).at(-1)!;
        expect(last).toMatchObject({
          type: 'issue_updated',
          actorId: await userIdOf(w.anna.email),
          payload: {
            field: 'epic',
            from: { id: epic, key: 'TKT-2', title: 'Онбординг' },
            to: null,
          },
        });
      }
    });

    it('keeps the issues blocked by the deleted issue blocked, without the link', async () => {
      const w = await world();
      const ids = await seed(
        w,
        Array.from({ length: 5 }, (_, i) => ({ type: 'task', title: `Задача ${i + 1}` })),
      );
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, w.vera.email), role: 'member' })
        .expect(201);
      const block = (ref: string, reason: string) =>
        kit
          .send('put', `${w.issuesUrl()}/${ref}/blocker`, w.anna.cookie)
          .send({ reason, blockingIssueId: ids[4] })
          .expect(200);
      await block('TKT-1', 'Нужны ключи');
      await block('TKT-3', 'Нужен стенд');

      await remove(w, w.vera.cookie, 'TKT-5').expect(204);

      const blockers = (await backlogOf(w)).map((issue) => issue.blocker);
      expect(blockers).toEqual([
        { reason: 'Нужны ключи', blockingIssue: null },
        null,
        { reason: 'Нужен стенд', blockingIssue: null },
        null,
      ]);
      for (const id of [ids[0]!, ids[2]!]) {
        const last = (await historyRows(id)).at(-1)!;
        expect(last).toMatchObject({
          type: 'issue_blocked',
          actorId: await userIdOf(w.vera.email),
          payload: { blockingIssue: null },
        });
      }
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

    it('returns the sprint of an issue with its id, number, name and status', async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'X' }).expect(201);
      const sprintId = await planSprintWith(w, 'Релиз 1.0', 1);

      const res = await read(w, w.anna.cookie, 'TKT-1').expect(200);

      expect(parseCard(res.body).sprint).toEqual({
        id: sprintId,
        number: 1,
        name: 'Релиз 1.0',
        status: 'planned',
      });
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

    describe('an issue of a completed sprint that leaves done', () => {
      const projectUrl = (w: World) => `/api/organizations/${w.org.id}/projects/TKT`;

      /** `TKT-1` with 5 points was done in the completed "Спринт 1"; `TKT-2` is in the backlog. */
      const completedWorld = async () => {
        const w = await patchWorld();
        const [issueId] = await seed(w, { ...task, storyPoints: 5 }, task);
        const sprintId = await startSprintWith(w, 'Спринт 1', 1);
        await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);
        await kit
          .send('post', `${projectUrl(w)}/sprints/${sprintId}/complete`, w.anna.cookie)
          .send({ openIssuesTo: 'backlog' })
          .expect(200);
        const backlog = async () =>
          backlogResponseSchema.parse(
            (await kit.send('get', `${projectUrl(w)}/backlog`, w.anna.cookie).expect(200)).body,
          );
        const backlogKeys = async () =>
          (await backlog()).sections
            .find((section) => section.kind === 'backlog')!
            .issues.map((issue) => issue.key);
        return { ...w, issueId: issueId!, sprintId, backlog, backlogKeys };
      };

      it('goes to the top of the backlog and leaves the sprint', async () => {
        const w = await completedWorld();
        expect(await w.backlogKeys()).toEqual(['TKT-2']);

        const res = await w.patch(w.vera.cookie, 'TKT-1', { status: 'in_progress' }).expect(200);

        expect(parseCard(res.body).sprint).toBeNull();
        expect(await w.backlogKeys()).toEqual(['TKT-1', 'TKT-2']);
      });

      it('keeps the result of the sprint and writes one history entry', async () => {
        const w = await completedWorld();
        const before = await historyRows(w.issueId);

        await w.patch(w.vera.cookie, 'TKT-1', { status: 'todo' }).expect(200);

        const sprint = await kit.prisma.sprint.findUniqueOrThrow({ where: { id: w.sprintId } });
        expect(sprint.completedPoints).toBe(5);
        const link = await kit.prisma.sprintIssue.findUniqueOrThrow({
          where: { sprintId_issueId: { sprintId: w.sprintId, issueId: w.issueId } },
        });
        expect(link.outcome).toBe('done');
        expect((await w.backlog()).velocity).toBe(5);
        const added = (await historyRows(w.issueId)).slice(before.length);
        expect(added).toHaveLength(1);
        expect(added[0]!.payload).toMatchObject({ field: 'status' });
      });

      it('stays in the sprint when only the priority changes', async () => {
        const w = await completedWorld();

        const res = await w.patch(w.vera.cookie, 'TKT-1', { priority: 'high' }).expect(200);

        expect(parseCard(res.body).sprint).toMatchObject({ id: w.sprintId });
        expect(await w.backlogKeys()).toEqual(['TKT-2']);
      });

      it('stays in an active sprint', async () => {
        const w = await patchWorld();
        await seed(w, task);
        const sprintId = await startSprintWith(w, 'Спринт 1', 1);
        await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);

        const res = await w.patch(w.vera.cookie, 'TKT-1', { status: 'review' }).expect(200);

        expect(parseCard(res.body).sprint).toMatchObject({ id: sprintId });
      });
    });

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

    describe('completion time', () => {
      const completedAt = async (issueId: string) =>
        (await kit.prisma.issue.findUniqueOrThrow({ where: { id: issueId } })).completedAt;

      it('sets completed_at when the status changes to done', async () => {
        const w = await patchWorld();
        const [issueId] = await seed(w, task);
        const before = Date.now();

        await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);

        const at = await completedAt(issueId!);
        expect(at).not.toBeNull();
        expect(at!.getTime()).toBeGreaterThanOrEqual(before - 1000);
        expect(at!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      });

      it('clears completed_at when the status changes from done to todo', async () => {
        const w = await patchWorld();
        const [issueId] = await seed(w, task);
        await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);

        await w.patch(w.anna.cookie, 'TKT-1', { status: 'todo' }).expect(200);

        expect(await completedAt(issueId!)).toBeNull();
      });

      it('keeps completed_at when the priority of a done issue changes', async () => {
        const w = await patchWorld();
        const [issueId] = await seed(w, task);
        await w.patch(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(200);
        const first = await completedAt(issueId!);

        await w.patch(w.anna.cookie, 'TKT-1', { priority: 'high' }).expect(200);

        expect(await completedAt(issueId!)).toEqual(first);
      });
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

    it('answers 400 EPIC_CANNOT_BE_IN_SPRINT when an issue of a sprint becomes an epic', async () => {
      const w = await patchWorld();
      await seed(w, { type: 'task', title: 'Без оценки' });
      const sprintId = await planSprintWith(w, 'Спринт 1', 1);

      const res = await w.patch(w.anna.cookie, 'TKT-1', { type: 'epic' }).expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_IN_SPRINT');
      const card = await w.read();
      expect(card.type).toBe('task');
      expect(card.sprint?.id).toBe(sprintId);
    });

    it('answers 400 EPIC_CANNOT_BE_IN_SPRINT when an estimated issue of a sprint becomes an epic and loses its estimate', async () => {
      const w = await patchWorld();
      await seed(w, task);
      await planSprintWith(w, 'Спринт 1', 1);

      const res = await w
        .patch(w.anna.cookie, 'TKT-1', { type: 'epic', storyPoints: null })
        .expect(400);

      expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_IN_SPRINT');
      expect((await w.read()).storyPoints).toBe(3);
    });

    describe('estimate in an active sprint', () => {
      const started = async () => {
        const w = await patchWorld();
        const [id] = await seed(w, task);
        const sprintId = await startSprintWith(w, 'Спринт 1', 1);
        return { w, id: id!, sprintId };
      };
      const scopeOf = (sprintId: string) =>
        kit.prisma.sprintScopeChange.findMany({ where: { sprintId } });

      it('logs a raised estimate with both values and the author and keeps points_at_add', async () => {
        const { w, id, sprintId } = await started();

        await w.patch(w.vera.cookie, 'TKT-1', { storyPoints: 5 }).expect(200);

        expect(await scopeOf(sprintId)).toMatchObject([
          {
            issueId: id,
            kind: 'estimate_changed',
            pointsBefore: 3,
            pointsAfter: 5,
            actorId: await w.userId(w.vera.email),
          },
        ]);
        const link = await kit.prisma.sprintIssue.findUniqueOrThrow({
          where: { sprintId_issueId: { sprintId, issueId: id } },
        });
        expect(link.pointsAtAdd).toBe(3);
      });

      it('logs a cleared estimate with an empty value after', async () => {
        const { w, sprintId } = await started();

        await w.patch(w.anna.cookie, 'TKT-1', { storyPoints: null }).expect(200);

        expect(await scopeOf(sprintId)).toMatchObject([
          { kind: 'estimate_changed', pointsBefore: 3, pointsAfter: null },
        ]);
      });

      it('logs nothing for the same estimate or another field', async () => {
        const { w, sprintId } = await started();

        await w.patch(w.anna.cookie, 'TKT-1', { storyPoints: 3 }).expect(200);
        await w.patch(w.anna.cookie, 'TKT-1', { priority: 'high' }).expect(200);

        expect(await scopeOf(sprintId)).toEqual([]);
      });

      it('logs nothing when the same request is refused with EPIC_CANNOT_BE_IN_SPRINT', async () => {
        const { w, sprintId } = await started();

        const res = await w
          .patch(w.anna.cookie, 'TKT-1', { type: 'epic', storyPoints: null })
          .expect(400);

        expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_IN_SPRINT');
        expect(await scopeOf(sprintId)).toEqual([]);
      });

      it('logs nothing for an issue of the backlog or of a planned sprint', async () => {
        const w = await patchWorld();
        await seed(w, task, { ...task, title: 'Вторая' });
        const planned = await planSprintWith(w, 'Спринт 1', 2);

        await w.patch(w.anna.cookie, 'TKT-1', { storyPoints: 5 }).expect(200);
        await w.patch(w.anna.cookie, 'TKT-2', { storyPoints: 5 }).expect(200);

        expect(await scopeOf(planned)).toEqual([]);
      });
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

    describe('between sections', () => {
      type World = Awaited<ReturnType<typeof world>>;
      const plan = async (w: World, name = 'Спринт 1', key = 'TKT', cookie = w.anna.cookie) => {
        const res = await kit
          .send('post', `/api/organizations/${w.org.id}/projects/${key}/sprints`, cookie)
          .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201);
        return res.body.id as string;
      };
      const sections = async (w: World, cookie = w.anna.cookie) => {
        const res = await w.backlog(cookie).expect(200);
        return backlogResponseSchema.parse(res.body).sections.map((section) => ({
          name: section.kind === 'sprint' ? section.sprint.name : 'backlog',
          keys: section.issues.map((issue) => issue.key),
        }));
      };
      const sectionKeys = async (w: World, name: string) =>
        (await sections(w)).find((section) => section.name === name)?.keys;
      const sprintOf = async (id: string) =>
        (await kit.prisma.issue.findUniqueOrThrow({ where: { id } })).sprintId;

      it('moves an issue from the backlog into an empty sprint', async () => {
        const w = await world();
        const [, t2] = await seed(w, 3);
        const sprint = await plan(w);

        await move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: null }).expect(204);

        expect(await sections(w)).toEqual([
          { name: 'Спринт 1', keys: ['TKT-2'] },
          { name: 'backlog', keys: ['TKT-1', 'TKT-3'] },
        ]);
      });

      it('moves an issue into a sprint after the anchor', async () => {
        const w = await world();
        const [t1, t2, t3] = await seed(w, 3);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: null }).expect(204);
        await move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        await move(w, w.anna.cookie, t3!, { sprintId: sprint, afterIssueId: t1 }).expect(204);

        expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-1', 'TKT-3', 'TKT-2']);
        expect(await sectionKeys(w, 'backlog')).toEqual([]);
      });

      it('moves an issue from a sprint back to the top of the backlog', async () => {
        const w = await world();
        const [t1] = await seed(w, 3);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        await move(w, w.anna.cookie, t1!, { sprintId: null, afterIssueId: null }).expect(204);

        expect(await sections(w)).toEqual([
          { name: 'Спринт 1', keys: [] },
          { name: 'backlog', keys: ['TKT-1', 'TKT-2', 'TKT-3'] },
        ]);
      });

      it('moves an issue from one sprint to another after the anchor', async () => {
        const w = await world();
        const [t1, t2] = await seed(w, 2);
        const first = await plan(w, 'Спринт 1');
        const second = await plan(w, 'Спринт 2');
        await move(w, w.anna.cookie, t1!, { sprintId: first, afterIssueId: null }).expect(204);
        await move(w, w.anna.cookie, t2!, { sprintId: second, afterIssueId: null }).expect(204);

        await move(w, w.anna.cookie, t1!, { sprintId: second, afterIssueId: t2 }).expect(204);

        expect(await sectionKeys(w, 'Спринт 1')).toEqual([]);
        expect(await sectionKeys(w, 'Спринт 2')).toEqual(['TKT-2', 'TKT-1']);
      });

      it('reorders an issue inside a sprint and leaves the backlog', async () => {
        const w = await world();
        const [t1, t2, t3, t4] = await seed(w, 4);
        const sprint = await plan(w);
        for (const id of [t3!, t2!, t1!]) {
          await move(w, w.anna.cookie, id, { sprintId: sprint, afterIssueId: null }).expect(204);
        }
        expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);

        await move(w, w.anna.cookie, t3!, { sprintId: sprint, afterIssueId: null }).expect(204);

        expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
        expect(await sectionKeys(w, 'backlog')).toEqual(['TKT-4']);
        expect(t4).toBeDefined();
      });

      it('answers 204 and keeps the order when the issue already stands in place', async () => {
        const w = await world();
        const [t1, t2] = await seed(w, 2);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: null }).expect(204);
        await move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        await move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: t1 }).expect(204);

        expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-1', 'TKT-2']);
      });

      it('answers 404 SPRINT_NOT_FOUND for an unknown sprint and keeps the issue in the backlog', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);

        const res = await move(w, w.anna.cookie, t1!, {
          sprintId: '0198a7a0-0000-7000-8000-000000000000',
          afterIssueId: null,
        }).expect(404);

        expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('answers 404 SPRINT_NOT_FOUND for a sprint of another project', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const webSprint = await plan(w, 'Спринт WEB', 'WEB');

        const res = await move(w, w.anna.cookie, t1!, {
          sprintId: webSprint,
          afterIssueId: null,
        }).expect(404);

        expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('answers 404 SPRINT_NOT_FOUND for a sprint of another organization', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const bob = await kit.signUp({ name: 'Боб' });
        const beta = await kit.createOrganization(bob.cookie, 'Beta');
        await kit
          .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
          .send({ name: 'Bet', key: 'BET' })
          .expect(201);
        const res0 = await kit
          .send('post', `/api/organizations/${beta.id}/projects/BET/sprints`, bob.cookie)
          .send({ name: 'Чужой', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201);

        const res = await move(w, w.anna.cookie, t1!, {
          sprintId: res0.body.id,
          afterIssueId: null,
        }).expect(404);

        expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('answers 409 SPRINT_NOT_PLANNED for a completed sprint and keeps the issue in the backlog', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const project = await kit.prisma.project.findFirstOrThrow({
          where: { organizationId: w.org.id, key: 'TKT' },
        });
        const done = await kit.prisma.sprint.create({
          data: {
            id: newId(),
            organizationId: w.org.id,
            projectId: project.id,
            number: 1,
            name: 'Готовый',
            status: 'completed',
            startDate: new Date('2026-12-01'),
            endDate: new Date('2026-12-14'),
            completedAt: new Date('2026-12-14T12:00:00Z'),
            completedPoints: 5,
          },
        });

        const res = await move(w, w.anna.cookie, t1!, {
          sprintId: done.id,
          afterIssueId: null,
        }).expect(409);

        expect(errorOf(res.body).code).toBe('SPRINT_NOT_PLANNED');
        expect(await sprintOf(t1!)).toBeNull();
      });

      describe('active sprint', () => {
        const startUrl = (w: World, sprintId: string) =>
          `/api/organizations/${w.org.id}/projects/TKT/sprints/${sprintId}/start`;
        /** TKT-1..3 (5 points each) in "Спринт 1", started; "Спринт 2" planned; TKT-4 in the backlog. */
        const started = async () => {
          const w = await world();
          const ids: string[] = [];
          for (let number = 1; number <= 4; number += 1) {
            const res = await w
              .create(w.anna.cookie, { type: 'task', title: `T${number}`, storyPoints: 5 })
              .expect(201);
            ids.push(issueSummarySchema.parse(res.body).id);
          }
          const first = await plan(w);
          const second = await plan(w, 'Спринт 2');
          for (const id of [ids[2]!, ids[1]!, ids[0]!]) {
            await move(w, w.anna.cookie, id, { sprintId: first, afterIssueId: null }).expect(204);
          }
          await kit
            .send('post', startUrl(w, first), w.anna.cookie)
            .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
            .expect(200);
          return { w, ids, first, second };
        };
        const links = (sprintId: string) =>
          kit.prisma.sprintIssue.findMany({
            where: { sprintId },
            orderBy: { issueId: 'asc' },
          });

        const userIdOf = async (email: string) =>
          (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
        const changes = (sprintId: string) =>
          kit.prisma.sprintScopeChange.findMany({
            where: { sprintId },
            orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
          });
        const linkOf = (sprintId: string, issueId: string) =>
          kit.prisma.sprintIssue.findUnique({ where: { sprintId_issueId: { sprintId, issueId } } });
        const committedOf = async (sprintId: string) =>
          (await kit.prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } })).committedPoints;

        it('adds an issue from the backlog to the active sprint and logs the addition', async () => {
          const { w, ids, first } = await started();

          await move(w, w.anna.cookie, ids[3]!, { sprintId: first, afterIssueId: ids[0]! }).expect(
            204,
          );

          expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-1', 'TKT-4', 'TKT-2', 'TKT-3']);
          expect(await committedOf(first)).toBe(15);
          expect(await linkOf(first, ids[3]!)).toMatchObject({
            committed: false,
            pointsAtAdd: 5,
            removedAt: null,
            outcome: null,
          });
          const [change] = await changes(first);
          expect(change).toMatchObject({
            issueId: ids[3],
            kind: 'added',
            pointsBefore: null,
            pointsAfter: 5,
            actorId: await userIdOf(w.anna.email),
          });
          expect(await changes(first)).toHaveLength(1);
        });

        it('adds an issue from a planned sprint to the active sprint', async () => {
          const { w, ids, first, second } = await started();
          await move(w, w.anna.cookie, ids[3]!, { sprintId: second, afterIssueId: null }).expect(
            204,
          );
          expect(await changes(first)).toEqual([]);

          await move(w, w.anna.cookie, ids[3]!, { sprintId: first, afterIssueId: null }).expect(
            204,
          );

          expect(await sprintOf(ids[3]!)).toBe(first);
          expect(await linkOf(first, ids[3]!)).toMatchObject({ committed: false, pointsAtAdd: 5 });
          expect(await changes(first)).toHaveLength(1);
        });

        it('adds an issue without an estimate with empty points', async () => {
          const { w, first } = await started();
          const res = await w.create(w.anna.cookie, { type: 'task', title: 'Без оценки' });
          const id = issueSummarySchema.parse(res.body).id;

          await move(w, w.anna.cookie, id, { sprintId: first, afterIssueId: null }).expect(204);

          expect(await linkOf(first, id)).toMatchObject({ committed: false, pointsAtAdd: null });
          expect(await changes(first)).toMatchObject([
            { kind: 'added', pointsBefore: null, pointsAfter: null },
          ]);
        });

        it('removes an issue of the commitment into the backlog and keeps the commitment', async () => {
          const { w, ids, first } = await started();

          await move(w, w.vera.cookie, ids[0]!, { sprintId: null, afterIssueId: null }).expect(403);
          await move(w, w.gleb.cookie, ids[0]!, { sprintId: null, afterIssueId: null }).expect(204);

          expect(await sprintOf(ids[0]!)).toBeNull();
          expect(await sectionKeys(w, 'backlog')).toEqual(['TKT-1', 'TKT-4']);
          expect(await committedOf(first)).toBe(15);
          const link = await linkOf(first, ids[0]!);
          expect(link).toMatchObject({ committed: true, pointsAtAdd: 5, outcome: 'removed' });
          expect(link?.removedAt).not.toBeNull();
          expect(await changes(first)).toMatchObject([
            {
              issueId: ids[0],
              kind: 'removed',
              pointsBefore: 5,
              pointsAfter: null,
              actorId: await userIdOf(w.gleb.email),
            },
          ]);
        });

        it('removes an issue of the active sprint into a planned sprint', async () => {
          const { w, ids, first, second } = await started();

          await move(w, w.anna.cookie, ids[1]!, { sprintId: second, afterIssueId: null }).expect(
            204,
          );

          expect(await sectionKeys(w, 'Спринт 2')).toEqual(['TKT-2']);
          expect(await linkOf(first, ids[1]!)).toMatchObject({ outcome: 'removed' });
          expect(await changes(first)).toMatchObject([{ kind: 'removed', pointsBefore: 5 }]);
          expect(await changes(second)).toEqual([]);
          expect(await kit.prisma.sprintIssue.count({ where: { sprintId: second } })).toBe(0);
        });

        it('reuses the link of a returned issue and logs removal and addition in order', async () => {
          const { w, ids, first } = await started();
          const before = await linkOf(first, ids[0]!);
          await move(w, w.anna.cookie, ids[0]!, { sprintId: null, afterIssueId: null }).expect(204);
          await kit.prisma.issue.update({ where: { id: ids[0]! }, data: { storyPoints: 8 } });

          await move(w, w.anna.cookie, ids[0]!, { sprintId: first, afterIssueId: null }).expect(
            204,
          );

          const link = await linkOf(first, ids[0]!);
          expect(link).toMatchObject({ committed: true, pointsAtAdd: 5, outcome: null });
          expect(link?.removedAt).toBeNull();
          expect(link?.addedAt).toEqual(before?.addedAt);
          expect(await committedOf(first)).toBe(15);
          expect(await changes(first)).toMatchObject([
            { kind: 'removed', pointsBefore: 5, pointsAfter: null },
            { kind: 'added', pointsBefore: null, pointsAfter: 8 },
          ]);
        });

        it('writes nothing for moves between the backlog and a planned sprint', async () => {
          const { w, ids, first, second } = await started();

          await move(w, w.anna.cookie, ids[3]!, { sprintId: second, afterIssueId: null }).expect(
            204,
          );
          await move(w, w.anna.cookie, ids[3]!, { sprintId: null, afterIssueId: null }).expect(204);

          expect(await changes(first)).toEqual([]);
          expect(await kit.prisma.sprintIssue.count({ where: { sprintId: first } })).toBe(3);
        });

        it('answers 409 SPRINT_NOT_PLANNED for a completed sprint and writes nothing', async () => {
          const { w, ids, first } = await started();
          const project = await kit.prisma.project.findFirstOrThrow({
            where: { organizationId: w.org.id, key: 'TKT' },
          });
          const done = await kit.prisma.sprint.create({
            data: {
              id: newId(),
              organizationId: w.org.id,
              projectId: project.id,
              number: 9,
              name: 'Готовый',
              status: 'completed',
              startDate: new Date('2026-12-01'),
              endDate: new Date('2026-12-14'),
              completedAt: new Date('2026-12-14T12:00:00Z'),
              completedPoints: 5,
            },
          });

          const res = await move(w, w.anna.cookie, ids[0]!, {
            sprintId: done.id,
            afterIssueId: null,
          }).expect(409);

          expect(errorOf(res.body).code).toBe('SPRINT_NOT_PLANNED');
          expect(await sprintOf(ids[0]!)).toBe(first);
          expect(await changes(first)).toEqual([]);
          expect(await linkOf(first, ids[0]!)).toMatchObject({ outcome: null });
        });

        it('lets a Developer add an issue and records the author', async () => {
          const { w, ids, first } = await started();
          await kit
            .send(
              'patch',
              `/api/organizations/${w.org.id}/projects/TKT/members/${await kit.membershipIdOf(w.org.id, w.gleb.email)}`,
              w.anna.cookie,
            )
            .send({ scrumRole: 'developer' })
            .expect(200);

          await move(w, w.gleb.cookie, ids[3]!, { sprintId: first, afterIssueId: null }).expect(
            204,
          );

          expect(await changes(first)).toMatchObject([
            { kind: 'added', actorId: await userIdOf(w.gleb.email) },
          ]);
        });

        it.each([
          ['an implicit Viewer', 'vera'],
          ['an explicit Viewer', 'dina'],
        ] as const)('answers 403 for %s and writes nothing', async (_name, who) => {
          const { w, ids, first } = await started();

          const res = await move(w, w[who].cookie, ids[3]!, {
            sprintId: first,
            afterIssueId: null,
          }).expect(403);

          expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
          expect(await sprintOf(ids[3]!)).toBeNull();
          expect(await changes(first)).toEqual([]);
          expect(await linkOf(first, ids[3]!)).toBeNull();
        });

        it('answers 404 SPRINT_NOT_FOUND for the active sprint of another organization', async () => {
          const { w, ids, first } = await started();
          const bob = await kit.signUp({ name: 'Боб' });
          const beta = await kit.createOrganization(bob.cookie, 'Beta');
          await kit
            .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
            .send({ name: 'Bet', key: 'BET' })
            .expect(201);
          const foreign = await kit
            .send('post', `/api/organizations/${beta.id}/projects/BET/sprints`, bob.cookie)
            .send({ name: 'Чужой', startDate: '2027-01-04', endDate: '2027-01-17' })
            .expect(201);
          await kit.prisma.sprint.update({
            where: { id: foreign.body.id },
            data: { status: 'active' },
          });

          const res = await move(w, w.anna.cookie, ids[3]!, {
            sprintId: foreign.body.id,
            afterIssueId: null,
          }).expect(404);

          expect(errorOf(res.body).code).toBe('SPRINT_NOT_FOUND');
          expect(await sprintOf(ids[3]!)).toBeNull();
          expect(await changes(foreign.body.id)).toEqual([]);
          expect(await changes(first)).toEqual([]);
        });

        it('answers 204 and reorders inside the active sprint without touching its issue links', async () => {
          const { w, ids, first } = await started();
          const before = await links(first);

          await move(w, w.anna.cookie, ids[2]!, { sprintId: first, afterIssueId: null }).expect(
            204,
          );

          expect(await sectionKeys(w, 'Спринт 1')).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
          expect(await links(first)).toEqual(before);
          expect(await changes(first)).toEqual([]);
          expect(
            (await kit.prisma.sprint.findUniqueOrThrow({ where: { id: first } })).committedPoints,
          ).toBe(15);
        });
      });

      it('answers 404 ANCHOR_ISSUE_NOT_FOUND for an anchor from the backlog', async () => {
        const w = await world();
        const [t1, t2, t3] = await seed(w, 3);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: null }).expect(204);

        const res = await move(w, w.anna.cookie, t3!, {
          sprintId: sprint,
          afterIssueId: t1,
        }).expect(404);

        expect(errorOf(res.body).code).toBe('ANCHOR_ISSUE_NOT_FOUND');
        expect(await sectionKeys(w, 'backlog')).toEqual(['TKT-1', 'TKT-3']);
      });

      it('answers 400 EPIC_CANNOT_BE_IN_SPRINT for an epic and keeps it in the backlog', async () => {
        const w = await world();
        const epic = await w.create(w.anna.cookie, { type: 'epic', title: 'E' }).expect(201);
        const epicId = issueSummarySchema.parse(epic.body).id;
        const sprint = await plan(w);

        const res = await move(w, w.anna.cookie, epicId, {
          sprintId: sprint,
          afterIssueId: null,
        }).expect(400);

        expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_IN_SPRINT');
        expect(await sprintOf(epicId)).toBeNull();
      });

      it('answers 400 EPIC_CANNOT_BE_IN_SPRINT when the issue becomes an epic while the move waits', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);
        let commitTypeChange!: () => void;
        const typeChangeCommits = new Promise<void>((resolve) => (commitTypeChange = resolve));
        let rowLocked!: () => void;
        const rowIsLocked = new Promise<void>((resolve) => (rowLocked = resolve));
        // Another transaction holds the row of the issue and turns it into an epic.
        const typeChange = kit.prisma.$transaction(async (tx) => {
          await tx.$executeRaw`UPDATE issues SET type = 'epic' WHERE id = ${t1!}::uuid`;
          rowLocked();
          await typeChangeCommits;
        });
        await rowIsLocked;

        const request = move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).then(
          (res) => res,
        );
        await vi.waitFor(
          async () => {
            const waiting = await kit.prisma.$queryRaw<{ pid: number }[]>`
              SELECT pid FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`;
            expect(waiting.length).toBeGreaterThan(0);
          },
          { timeout: 5000, interval: 25 },
        );
        commitTypeChange();
        await typeChange;
        const res = await request;

        expect(res.status).toBe(400);
        expect(errorOf(res.body).code).toBe('EPIC_CANNOT_BE_IN_SPRINT');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('moves an epic inside the backlog', async () => {
        const w = await world();
        await seed(w, 2);
        const epic = await w.create(w.anna.cookie, { type: 'epic', title: 'E' }).expect(201);

        await move(w, w.anna.cookie, issueSummarySchema.parse(epic.body).id, {
          sprintId: null,
          afterIssueId: null,
        }).expect(204);

        expect(await order(w)).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
      });

      it('lets a Member with the scrum role Developer move an issue into a sprint', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);
        await kit
          .send(
            'patch',
            `/api/organizations/${w.org.id}/projects/TKT/members/${await kit.membershipIdOf(w.org.id, w.gleb.email)}`,
            w.anna.cookie,
          )
          .send({ scrumRole: 'developer' })
          .expect(200);

        await move(w, w.gleb.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        expect(await sprintOf(t1!)).toBe(sprint);
      });

      it('lets an Owner outside the project move an issue into a sprint', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);

        await move(w, w.boris.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        expect(await sprintOf(t1!)).toBe(sprint);
      });

      it('answers 403 FORBIDDEN_PROJECT_ROLE for an implicit Viewer and keeps the issue in the backlog', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);

        const res = await move(w, w.vera.cookie, t1!, {
          sprintId: sprint,
          afterIssueId: null,
        }).expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('answers 403 FORBIDDEN_PROJECT_ROLE for an explicit Viewer and keeps the issue in its sprint', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        const res = await move(w, w.dina.cookie, t1!, {
          sprintId: null,
          afterIssueId: null,
        }).expect(403);

        expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
        expect(await sprintOf(t1!)).toBe(sprint);
      });

      it('answers 404 ORGANIZATION_NOT_FOUND for a user outside the organization', async () => {
        const w = await world();
        const [t1] = await seed(w, 1);
        const sprint = await plan(w);
        const outsider = await kit.signUp({ name: 'Чужой' });

        const res = await move(w, outsider.cookie, t1!, {
          sprintId: sprint,
          afterIssueId: null,
        }).expect(404);

        expect(errorOf(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
        expect(await sprintOf(t1!)).toBeNull();
      });

      it('queues two parallel moves into one sprint after the same anchor', async () => {
        const w = await world();
        const [t1, t2, t3] = await seed(w, 3);
        const sprint = await plan(w);
        await move(w, w.anna.cookie, t1!, { sprintId: sprint, afterIssueId: null }).expect(204);

        const results = await Promise.all([
          move(w, w.anna.cookie, t2!, { sprintId: sprint, afterIssueId: t1 }),
          move(w, w.boris.cookie, t3!, { sprintId: sprint, afterIssueId: t1 }),
        ]);

        expect(results.map((res) => res.status)).toEqual([204, 204]);
        const keys = (await sectionKeys(w, 'Спринт 1'))!;
        expect(keys[0]).toBe('TKT-1');
        expect([...keys].sort()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
        const ranks = (
          await kit.prisma.issue.findMany({ where: { organizationId: w.org.id } })
        ).map((row) => row.backlogRank);
        expect(new Set(ranks).size).toBe(ranks.length);
      });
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

  describe('a text that cannot be stored', () => {
    /** `TKT-1` of Anna with helpers to change it and to read it back. */
    const oneIssue = async () => {
      const w = await world();
      await w.create(w.anna.cookie, { type: 'task', title: 'Форма входа' }).expect(201);
      const url = `${w.issuesUrl()}/TKT-1`;
      const patch = (body: object) => kit.send('patch', url, w.anna.cookie).send(body);
      const block = (reason: string) =>
        kit.send('put', `${url}/blocker`, w.anna.cookie).send({ reason, blockingIssueId: null });
      const read = async () =>
        parseCard((await kit.send('get', url, w.anna.cookie).expect(200)).body);
      return { patch, block, read };
    };

    it.each([
      ['NUL', 'а\u0000б'],
      ['a lone surrogate', 'а\ud800б'],
      ['NUL at the end', 'Форма входа\u0000'],
    ])('answers 400 for %s in the title and creates no issue', async (_title, title) => {
      const w = await world();

      await w.create(w.anna.cookie, { type: 'task', title }).expect(400);

      expect(await issueCount('TKT', w.org.id)).toBe(0);
      await w.create(w.anna.cookie, { type: 'task', title: 'Форма входа' }).expect(201);
    });

    it('creates an issue with a whole emoji in the title', async () => {
      const w = await world();

      const res = await w.create(w.anna.cookie, { type: 'task', title: 'Запуск 🚀' }).expect(201);

      expect(res.body.title).toBe('Запуск 🚀');
      const stored = await kit.prisma.issue.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(stored.title).toBe('Запуск 🚀');
    });

    it.each([
      ['NUL', 'the new title', (value: string) => ({ title: value }), 'а\u0000б'],
      ['a lone surrogate', 'the new title', (value: string) => ({ title: value }), 'а\ud800б'],
      [
        'NUL',
        'an acceptance criterion',
        (value: string) => ({ acceptanceCriteria: [{ text: value, done: false }] }),
        'а\u0000б',
      ],
      [
        'a lone surrogate',
        'an acceptance criterion',
        (value: string) => ({ acceptanceCriteria: [{ text: value, done: false }] }),
        'а\ud800б',
      ],
    ])('answers 400 for %s in %s and changes nothing', async (_char, _field, body, value) => {
      const w = await oneIssue();
      const before = await w.read();

      await w.patch(body(value)).expect(400);

      expect(await w.read()).toEqual(before);
      await w.patch(body('аб')).expect(200);
    });

    it.each([
      ['NUL', 'а\u0000б'],
      ['a lone surrogate', 'а\ud800б'],
    ])('answers 400 for %s in the block reason and blocks nothing', async (_title, reason) => {
      const w = await oneIssue();
      const before = await w.read();

      await w.block(reason).expect(400);

      expect(await w.read()).toEqual(before);
      await w.block('аб').expect(200);
    });

    const inParagraph = (value: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
    });

    it.each([
      ['NUL', 'the text of a paragraph', inParagraph, 'а\u0000б'],
      ['a lone surrogate', 'the text of a paragraph', inParagraph, 'а\ud800б'],
      [
        'NUL',
        'the language of a code block',
        (value: string) => ({
          type: 'doc',
          content: [{ type: 'codeBlock', attrs: { language: value } }],
        }),
        'а\u0000б',
      ],
      [
        'NUL',
        'the address of a link',
        (value: string) => ({
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'x',
                  marks: [{ type: 'link', attrs: { href: `https://example.com/${value}` } }],
                },
              ],
            },
          ],
        }),
        'а\u0000б',
      ],
      [
        'NUL',
        'the type of an ordered list',
        (value: string) => ({
          type: 'doc',
          content: [{ type: 'orderedList', attrs: { type: value } }],
        }),
        'а\u0000б',
      ],
    ])(
      'answers 400 for %s in %s of the description and keeps it',
      async (_char, _field, doc, value) => {
        const w = await oneIssue();
        await w.patch({ description: inParagraph('Старое') }).expect(200);

        await w.patch({ description: doc(value) }).expect(400);

        expect((await w.read()).description).toEqual(inParagraph('Старое'));
        await w.patch({ description: doc('аб') }).expect(200);
      },
    );
  });
});
