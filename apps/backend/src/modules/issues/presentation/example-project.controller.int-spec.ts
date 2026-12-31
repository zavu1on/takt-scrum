import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  backlogResponseSchema,
  exampleProjectResponseSchema,
  issueDetailSchema,
  projectResponseSchema,
  projectsResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { IssueActivityLog } from '../application/ports/issue-activity-log.js';

const numbers = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('example project (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" without projects, with the Owner Anna. */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const base = `/api/organizations/${org.id}/projects`;
    const create = (body: object = { locale: 'ru' }, cookie = anna.cookie) =>
      kit.send('post', `${base}/example`, cookie).send(body);
    const get = async (path = '', cookie = anna.cookie) =>
      (await kit.send('get', `${base}${path}`, cookie).expect(200)).body;
    const backlog = async (key = 'PRM') =>
      backlogResponseSchema.parse(await get(`/${key}/backlog`));
    const card = async (ref: string) =>
      issueDetailSchema.parse(await get(`/${ref.split('-')[0]}/issues/${ref}`));
    const projectCount = () => kit.prisma.project.count({ where: { organizationId: org.id } });
    return { org, anna, base, create, get, backlog, card, projectCount };
  };

  describe('POST /api/organizations/:orgId/projects/example', () => {
    it('describes the request body with the languages ru and en in the OpenAPI document', async () => {
      const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);

      const path = '/api/organizations/{orgId}/projects/example';
      expect(res.body.paths[path].post.requestBody).toEqual({
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: { locale: { type: 'string', enum: ['ru', 'en'] } },
              required: ['locale'],
              additionalProperties: false,
            },
          },
        },
      });
    });

    it('creates the project "Пример" with the key PRM and the creator as its Lead', async () => {
      const w = await world();

      const res = await w.create().expect(201);

      expect(exampleProjectResponseSchema.parse(res.body)).toEqual({ key: 'PRM' });
      expect(projectsResponseSchema.parse(await w.get())).toMatchObject([
        { key: 'PRM', name: 'Пример' },
      ]);
      expect(projectResponseSchema.parse(await w.get('/PRM'))).toMatchObject({
        name: 'Пример',
        description:
          'Сервис записи на занятия. Клиенты смотрят расписание, записываются на занятия и получают напоминания.',
        defaultSprintDays: 14,
        myRole: 'lead',
      });
    });

    it('puts three epics and twelve issues into one backlog section in number order', async () => {
      const w = await world();
      await w.create().expect(201);

      const { sections } = await w.backlog();

      expect(sections.map((section) => section.kind)).toEqual(['backlog']);
      const rows = sections[0]!.issues;
      expect(rows.map((row) => row.key)).toEqual(numbers(1, 15).map((n) => `PRM-${n}`));
      expect(rows.map((row) => row.type === 'epic')).toEqual(numbers(1, 15).map((n) => n <= 3));
      expect(rows.map((row) => row.status)).toEqual(Array(15).fill('backlog'));
      expect(rows.map((row) => row.assigneeId)).toEqual(Array(15).fill(null));
    });

    it('makes every issue ready for a sprint, with an estimate and an epic', async () => {
      const w = await world();
      await w.create().expect(201);

      const rows = (await w.backlog()).sections[0]!.issues;
      const [epics, issues] = [rows.slice(0, 3), rows.slice(3)];
      const [schedule, booking, reminders] = epics.map((epic) => epic.id);

      expect(issues.map((issue) => issue.ready)).toEqual(Array(12).fill(true));
      expect(issues.map((issue) => issue.storyPoints)).toEqual([
        3, 5, 5, 3, 2, 3, 3, 3, 5, 8, 1, 5,
      ]);
      expect(issues.map((issue) => issue.epicId)).toEqual([
        schedule,
        schedule,
        booking,
        booking,
        schedule,
        booking,
        schedule,
        reminders,
        reminders,
        booking,
        booking,
        reminders,
      ]);
    });

    it('gives an issue card a description and unchecked criteria, reported by the creator', async () => {
      const w = await world();
      await w.create().expect(201);

      const card = await w.card('PRM-4');

      expect(card.title).toBe('Настроить базу данных занятий');
      expect(card.priority).toBe('high');
      expect(card.description).toMatchObject({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text' }] }],
      });
      expect(card.acceptanceCriteria.length).toBeGreaterThan(0);
      expect(card.acceptanceCriteria.map((criterion) => criterion.done)).not.toContain(true);
      expect(card.reporter?.name).toBe('Анна');
      expect(card.assignee).toBeNull();
      expect(card.sprint).toBeNull();
    });

    it('records one history event, the creation by the creator, for each issue', async () => {
      const w = await world();
      await w.create().expect(201);
      const anna = await kit.prisma.user.findFirstOrThrow({ where: { email: w.anna.email } });

      const where = { organizationId: w.org.id };
      const events = await kit.prisma.activityEvent.findMany({ where });
      const issues = await kit.prisma.issue.findMany({ where });

      expect(events.map((event) => event.type)).toEqual(Array(15).fill('issue_created'));
      expect(events.map((event) => event.actorId)).toEqual(Array(15).fill(anna.id));
      expect(new Set(events.map((event) => event.issueId))).toEqual(
        new Set(issues.map((issue) => issue.id)),
      );
      expect(issues.map((issue) => issue.reporterId)).toEqual(Array(15).fill(anna.id));
    });

    it('leaves neither the project nor its issues when the writing of one issue fails', async () => {
      const w = await world();
      const log = app.get(IssueActivityLog, { strict: false });
      const append = log.append.bind(log);
      let written = 0;
      // The event of the eighth issue fails, so seven issues are already written by then.
      const spy = vi.spyOn(log, 'append').mockImplementation(async (events) => {
        written += 1;
        if (written === 8) throw new Error('The history is not available');
        await append(events);
      });

      const res = await w.create().expect(500);
      spy.mockRestore();

      expect(apiErrorSchema.parse(res.body).statusCode).toBe(500);
      expect(written).toBe(8);
      expect(projectsResponseSchema.parse(await w.get())).toEqual([]);
      expect(await w.projectCount()).toBe(0);
      expect(await kit.prisma.issue.count({ where: { organizationId: w.org.id } })).toBe(0);
    });

    it('writes the example in English with the key EXM', async () => {
      const w = await world();

      const res = await w.create({ locale: 'en' }).expect(201);

      expect(res.body).toEqual({ key: 'EXM' });
      const project = projectResponseSchema.parse(await w.get('/EXM'));
      expect(project.name).toBe('Example');
      expect(project.description).toBe(
        'A class booking service. Clients see the schedule, book classes and get reminders.',
      );
      const titles = (await w.backlog('EXM')).sections[0]!.issues.map((issue) => issue.title);
      expect(titles.slice(0, 4)).toEqual([
        'Class schedule',
        'Class booking',
        'Reminders',
        'Set up the class database',
      ]);
      const texts: unknown[] = [project.description, titles];
      for (const n of numbers(4, 15)) {
        const card = await w.card(`EXM-${n}`);
        texts.push(card.description, card.acceptanceCriteria);
      }
      expect(JSON.stringify(texts)).not.toMatch(/\p{Script=Cyrillic}/u);
    });

    it.each([
      ['an unknown language', { locale: 'de' }],
      ['no language', {}],
    ])('rejects %s with VALIDATION_ERROR and creates nothing', async (_title, body) => {
      const w = await world();

      const res = await w.create(body).set('x-request-id', 'bad-language').expect(400);

      const error = apiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.requestId).toBe('bad-language');
      expect(await w.projectCount()).toBe(0);
    });
  });

  describe('the key of the example', () => {
    const takeKeys = async (w: Awaited<ReturnType<typeof world>>, keys: string[]) => {
      for (const key of keys) {
        await kit
          .send('post', w.base, w.anna.cookie)
          .send({ name: `Проект ${key}`, key })
          .expect(201);
      }
    };

    it('is PRMA when an archived project holds PRM, which stays as it is', async () => {
      const w = await world();
      await takeKeys(w, ['PRM']);
      const where = { organizationId: w.org.id, key: 'PRM' };
      await kit.prisma.project.updateMany({ where, data: { archivedAt: new Date() } });
      const before = await kit.prisma.project.findFirstOrThrow({ where });

      const res = await w.create().expect(201);

      expect(res.body).toEqual({ key: 'PRMA' });
      expect(await kit.prisma.project.findFirstOrThrow({ where })).toEqual(before);
      expect(await kit.prisma.issue.count({ where: { projectId: before.id } })).toBe(0);
    });

    it('is PRMA for the second example, which is a project of its own', async () => {
      const w = await world();
      await w.create().expect(201);

      const res = await w.create().expect(201);

      expect(res.body).toEqual({ key: 'PRMA' });
      expect(projectResponseSchema.parse(await w.get('/PRMA')).name).toBe('Пример');
      expect((await w.backlog('PRMA')).sections[0]!.issues.map((issue) => issue.key)).toEqual(
        numbers(1, 15).map((n) => `PRMA-${n}`),
      );
    });

    it('gives PROJECT_KEY_TAKEN and no project when PRM and PRMA to PRMZ are taken', async () => {
      const w = await world();
      const letters = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
      await takeKeys(w, ['PRM', ...letters.map((letter) => `PRM${letter}`)]);

      const res = await w.create().expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('PROJECT_KEY_TAKEN');
      expect(await w.projectCount()).toBe(27);
      expect(await kit.prisma.issue.count({ where: { organizationId: w.org.id } })).toBe(0);
    });
  });

  describe('the right to create the example', () => {
    /** Vera is a Member of "Acme"; the flag says whether Members may create projects. */
    const aMember = async (membersCanCreateProjects: boolean) => {
      const w = await world();
      const vera = await kit.signUp({ name: 'Вера' });
      await kit.addMember(w.org.id, vera.email, 'member');
      await kit
        .send('patch', `/api/organizations/${w.org.id}`, w.anna.cookie)
        .send({ membersCanCreateProjects })
        .expect(200);
      return { ...w, vera };
    };

    it('refuses a Member while Members may not create projects', async () => {
      const w = await aMember(false);

      const res = await w.create({ locale: 'ru' }, w.vera.cookie).expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('PROJECT_CREATION_FORBIDDEN');
      expect(await w.projectCount()).toBe(0);
    });

    it('makes a Member the Lead while Members may create projects', async () => {
      const w = await aMember(true);

      await w.create({ locale: 'ru' }, w.vera.cookie).expect(201);

      expect(projectResponseSchema.parse(await w.get('/PRM', w.vera.cookie)).myRole).toBe('lead');
    });

    it('hides the organization from a user who is not in it', async () => {
      const w = await world();
      const gleb = await kit.signUp({ name: 'Глеб' });

      const res = await w.create({ locale: 'ru' }, gleb.cookie).expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      expect(await w.projectCount()).toBe(0);
    });
  });
});
