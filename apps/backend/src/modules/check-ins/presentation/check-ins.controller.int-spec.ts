import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  checkInDraftResponseSchema,
  checkInSchema,
  myCheckInResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

// 2027-01-08 is a Friday, 2027-01-09 is a Saturday and 2027-01-11 is a Monday. "Acme" lives in
// Europe/Moscow (UTC+3).
const EARLIER = '2027-01-04T07:00:00Z';
const FRIDAY = '2027-01-08T07:00:00Z';
const SATURDAY = '2027-01-09T07:00:00Z';
const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';

const ANSWERS = {
  doneText: 'Починил сборку',
  planText: 'Возьму ревью',
  blockersText: 'Жду доступ',
  confidence: 4,
};

const codeOf = (body: unknown) => apiErrorSchema.parse(body).code;

describe('check-ins (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Acme" with Anna (Owner of the organization, Lead of `TKT` and `WEB`), Boris (Member of `TKT`),
   * Vera (Admin of the organization outside the projects) and Gleb (Member outside the projects).
   * Both projects have an active sprint.
   */
  const world = async () => {
    const [anna, boris, vera, gleb] = await Promise.all([
      kit.signUp({ name: 'Анна' }),
      kit.signUp({ name: 'Борис' }),
      kit.signUp({ name: 'Вера' }),
      kit.signUp({ name: 'Глеб' }),
    ]);
    const org = await kit.createOrganization(anna.cookie);
    await kit.addMember(org.id, boris.email, 'member');
    await kit.addMember(org.id, vera.email, 'admin');
    await kit.addMember(org.id, gleb.email, 'member');
    for (const key of ['TKT', 'WEB']) {
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
        .send({ name: key, key })
        .expect(201);
    }
    const borisMembershipId = await kit.membershipIdOf(org.id, boris.email);
    const addBorisToProject = () =>
      kit
        .send('post', `/api/organizations/${org.id}/projects/TKT/members`, anna.cookie)
        .send({ membershipId: borisMembershipId, role: 'member', scrumRole: 'developer' })
        .expect(201);
    await addBorisToProject();
    const removeBorisFromProject = () =>
      kit
        .send(
          'delete',
          `/api/organizations/${org.id}/projects/TKT/members/${borisMembershipId}`,
          anna.cookie,
        )
        .expect(204);

    const base = (key: string) => `/api/organizations/${org.id}/projects/${key}/sprints`;
    /** Plans a sprint through the API and puts it into the status straight in the database. */
    const sprint = async (
      key = 'TKT',
      status: 'planned' | 'active' | 'completed' = 'active',
      period = { startDate: '2027-01-04', endDate: '2027-01-17' },
    ) => {
      const res = await kit
        .send('post', base(key), anna.cookie)
        .send({ name: 'Спринт', ...period })
        .expect(201);
      await kit.prisma.sprint.update({ where: { id: res.body.id }, data: { status } });
      return res.body.id as string;
    };
    const send = (
      cookie: string[],
      sprintId: string,
      { body = ANSWERS as object, at = MONDAY, key = 'TKT' } = {},
    ) =>
      kit
        .send('post', `${base(key)}/${sprintId}/check-ins`, cookie)
        .set('X-Takt-Now', at)
        .send(body);
    const mine = (cookie: string[], sprintId: string, { at = MONDAY, key = 'TKT' } = {}) =>
      kit.send('get', `${base(key)}/${sprintId}/check-ins/mine`, cookie).set('X-Takt-Now', at);
    const stored = (sprintId: string) =>
      kit.prisma.checkIn.findMany({ where: { sprintId }, orderBy: { id: 'asc' } });

    const draft = (cookie: string[], sprintId: string, { at = TUESDAY, key = 'TKT' } = {}) =>
      kit.send('get', `${base(key)}/${sprintId}/check-ins/draft`, cookie).set('X-Takt-Now', at);

    const issues = (key: string) => `/api/organizations/${org.id}/projects/${key}/issues`;
    /** Creates an issue long before the days of the tests, so that its history can go on. */
    const issue = async (title: string, key = 'TKT') => {
      const res = await kit
        .send('post', issues(key), anna.cookie)
        .set('X-Takt-Now', EARLIER)
        .send({ type: 'task', title })
        .expect(201);
      return res.body.key as string;
    };
    const change = (cookie: string[], ref: string, at: string, changes: object) =>
      kit
        .send('patch', `${issues(ref.split('-')[0]!)}/${ref}`, cookie)
        .set('X-Takt-Now', at)
        .send(changes)
        .expect(200);
    const remove = (cookie: string[], ref: string, at: string) =>
      kit
        .send('delete', `${issues(ref.split('-')[0]!)}/${ref}`, cookie)
        .set('X-Takt-Now', at)
        .expect(204);

    const borisInProject = { add: addBorisToProject, remove: removeBorisFromProject };
    const people = { anna, boris, vera, gleb, borisInProject, borisMembershipId };
    return { org, ...people, sprint, send, mine, draft, issue, change, remove, stored };
  };

  describe('POST /sprints/:sprintId/check-ins', () => {
    it('saves the check-in of a member and answers 201 with the answers and the date', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.send(w.boris.cookie, sprintId).expect(201);

      expect(checkInSchema.parse(res.body)).toMatchObject({
        ...ANSWERS,
        sprintId,
        date: '2027-01-11',
      });
      expect(await w.stored(sprintId)).toHaveLength(1);
    });

    it('takes a check-in without blockers', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w
        .send(w.boris.cookie, sprintId, { body: { ...ANSWERS, blockersText: null } })
        .expect(201);

      expect(res.body.blockersText).toBeNull();
    });

    it('takes one check-in in each of two projects on the same day', async () => {
      const w = await world();
      const tkt = await w.sprint('TKT');
      const web = await w.sprint('WEB');

      await w.send(w.anna.cookie, tkt).expect(201);
      await w.send(w.anna.cookie, web, { key: 'WEB' }).expect(201);

      expect(await w.stored(tkt)).toHaveLength(1);
      expect(await w.stored(web)).toHaveLength(1);
    });

    it('answers 409 to a second check-in of the day and keeps the first one', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w
        .send(w.boris.cookie, sprintId, { body: { ...ANSWERS, confidence: 2 } })
        .expect(409);

      expect(codeOf(res.body)).toBe('CHECK_IN_ALREADY_SENT');
      expect((await w.stored(sprintId)).map((row) => row.confidence)).toEqual([4]);
    });

    it('saves one of two concurrent check-ins', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const results = await Promise.all([
        w.send(w.boris.cookie, sprintId),
        w.send(w.boris.cookie, sprintId),
      ]);

      expect(results.map((res) => res.status).toSorted()).toEqual([201, 409]);
      const refused = results.find((res) => res.status === 409);
      expect(codeOf(refused?.body)).toBe('CHECK_IN_ALREADY_SENT');
      expect(await w.stored(sprintId)).toHaveLength(1);
    });

    it('takes the check-in of the next working day', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w.send(w.boris.cookie, sprintId, { at: TUESDAY }).expect(201);

      expect(res.body.date).toBe('2027-01-12');
    });

    it('takes the check-ins of two people in the same sprint', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      await w.send(w.anna.cookie, sprintId).expect(201);

      expect(await w.stored(sprintId)).toHaveLength(2);
    });

    it('dates the check-in with the day of the organization when UTC is still on Sunday', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.send(w.anna.cookie, sprintId, { at: '2027-01-10T21:30:00Z' }).expect(201);

      expect(res.body.date).toBe('2027-01-11');
    });

    it('answers 409 on Sunday and saves nothing', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.send(w.boris.cookie, sprintId, { at: SUNDAY }).expect(409);

      expect(codeOf(res.body)).toBe('CHECK_IN_NOT_WORKING_DAY');
      expect(await w.stored(sprintId)).toEqual([]);
    });

    it('takes the check-in on Saturday after Saturday joins the working days', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.anna.cookie, sprintId, { at: SATURDAY }).expect(409);
      await kit
        .send('patch', `/api/organizations/${w.org.id}`, w.anna.cookie)
        .send({ workingDays: [1, 2, 3, 4, 5, 6] })
        .expect(200);

      const res = await w.send(w.anna.cookie, sprintId, { at: SATURDAY }).expect(201);

      expect(res.body.date).toBe('2027-01-09');
    });

    it.each(['planned', 'completed'] as const)(
      'answers 409 for a %s sprint and saves nothing',
      async (status) => {
        const w = await world();
        const sprintId = await w.sprint('TKT', status);

        const res = await w.send(w.boris.cookie, sprintId).expect(409);

        expect(codeOf(res.body)).toBe('SPRINT_NOT_ACTIVE');
        expect(await w.stored(sprintId)).toEqual([]);
      },
    );

    it('takes a check-in in an active sprint that ended yesterday', async () => {
      const w = await world();
      const sprintId = await w.sprint('TKT', 'active', {
        startDate: '2027-01-04',
        endDate: '2027-01-10',
      });

      await w.send(w.boris.cookie, sprintId).expect(201);

      expect(await w.stored(sprintId)).toHaveLength(1);
    });

    it('answers 404 for a sprint of another project', async () => {
      const w = await world();
      const web = await w.sprint('WEB');

      const res = await w.send(w.boris.cookie, web).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
      expect(await w.stored(web)).toEqual([]);
    });

    it('answers 400 to invalid answers and saves nothing', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const { confidence: _, ...withoutConfidence } = ANSWERS;
      const invalid = [
        { ...ANSWERS, doneText: '' },
        { ...ANSWERS, planText: '   ' },
        { ...ANSWERS, blockersText: 'а'.repeat(2001) },
        withoutConfidence,
        { ...ANSWERS, confidence: 0 },
        { ...ANSWERS, confidence: 6 },
        { ...ANSWERS, confidence: 3.5 },
      ];

      for (const body of invalid) {
        await w.send(w.boris.cookie, sprintId, { body }).expect(400);
      }

      expect(await w.stored(sprintId)).toEqual([]);
    });

    it('takes three texts of 2000 characters', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const text = 'а'.repeat(2000);

      await w
        .send(w.boris.cookie, sprintId, {
          body: { doneText: text, planText: text, blockersText: text, confidence: 5 },
        })
        .expect(201);

      expect(await w.stored(sprintId)).toMatchObject([{ doneText: text, blockersText: text }]);
    });

    it('answers 403 to a member outside the project and saves nothing', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.send(w.gleb.cookie, sprintId).expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await w.stored(sprintId)).toEqual([]);
    });

    it('takes the check-in of an Admin outside the project', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      await w.send(w.vera.cookie, sprintId).expect(201);

      expect(await w.stored(sprintId)).toHaveLength(1);
    });
  });

  describe('GET /sprints/:sprintId/check-ins/mine', () => {
    const bodyOf = (body: unknown) => myCheckInResponseSchema.parse(body);

    it('allows sending to a user who did not send a check-in today', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.anna.cookie, sprintId).expect(201);

      const res = await w.mine(w.boris.cookie, sprintId).expect(200);

      expect(bodyOf(res.body)).toEqual({ canCheckIn: true, checkIn: null });
    });

    it('gives the answers of the check-in of today and does not allow sending', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w.mine(w.boris.cookie, sprintId).expect(200);

      expect(bodyOf(res.body)).toMatchObject({
        canCheckIn: false,
        checkIn: { ...ANSWERS, sprintId, date: '2027-01-11' },
      });
    });

    it('does not give the check-in of yesterday', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w.mine(w.boris.cookie, sprintId, { at: TUESDAY }).expect(200);

      expect(bodyOf(res.body)).toEqual({ canCheckIn: true, checkIn: null });
    });

    it('does not allow sending on Sunday', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.mine(w.boris.cookie, sprintId, { at: SUNDAY }).expect(200);

      expect(bodyOf(res.body)).toEqual({ canCheckIn: false, checkIn: null });
    });

    it('answers 403 to a member outside the project', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.mine(w.gleb.cookie, sprintId).expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_PROJECT_ROLE');
    });

    it('answers 404 for a sprint of another project', async () => {
      const w = await world();
      const web = await w.sprint('WEB');

      const res = await w.mine(w.boris.cookie, web).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
    });

    it('keeps the answers of a member who left the project and came back the same day', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);
      await w.borisInProject.remove();
      await w.borisInProject.add();

      const res = await w.mine(w.boris.cookie, sprintId).expect(200);

      expect(bodyOf(res.body)).toMatchObject({ canCheckIn: false, checkIn: ANSWERS });
    });
  });

  describe('GET /sprints/:sprintId/check-ins/draft', () => {
    const issuesOf = (body: unknown) => checkInDraftResponseSchema.parse(body).issues;

    it('gives the issues the user moved yesterday in the order of the last change', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const login = await w.issue('Форма входа');
      const api = await w.issue('Описать API');
      await w.change(w.boris.cookie, api, '2027-01-11T08:00:00Z', { status: 'in_progress' });
      await w.change(w.boris.cookie, login, '2027-01-11T09:00:00Z', { status: 'review' });
      await w.change(w.boris.cookie, login, '2027-01-11T10:00:00Z', { status: 'done' });

      const res = await w.draft(w.boris.cookie, sprintId).expect(200);

      expect(issuesOf(res.body)).toEqual([
        { key: api, title: 'Описать API', status: 'in_progress' },
        { key: login, title: 'Форма входа', status: 'done' },
      ]);
    });

    it('takes Friday and not Saturday when asked on Monday', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const friday = await w.issue('Пятничная');
      const saturday = await w.issue('Субботняя');
      await w.change(w.boris.cookie, friday, FRIDAY, { status: 'in_progress' });
      await w.change(w.boris.cookie, saturday, SATURDAY, { status: 'in_progress' });

      const res = await w.draft(w.boris.cookie, sprintId, { at: MONDAY }).expect(200);

      expect(issuesOf(res.body).map((item) => item.key)).toEqual([friday]);
    });

    it('gives an issue that is in no sprint', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const outside = await w.issue('Вне спринта');
      await w.change(w.boris.cookie, outside, MONDAY, { status: 'todo' });

      const res = await w.draft(w.boris.cookie, sprintId).expect(200);

      expect(issuesOf(res.body).map((item) => item.key)).toEqual([outside]);
      expect(
        await kit.prisma.issue.count({ where: { organizationId: w.org.id, sprintId: null } }),
      ).toBe(1);
    });

    it('gives nothing for the work of others, of other fields, projects and days', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/WEB/members`, w.anna.cookie)
        .send({ membershipId: w.borisMembershipId, role: 'member', scrumRole: 'developer' })
        .expect(201);
      const [ofAnna, estimated, deleted, today] = [
        await w.issue('Задача Анны'),
        await w.issue('Только оценка'),
        await w.issue('Удалённая'),
        await w.issue('Сегодняшняя'),
      ];
      const web = await w.issue('Другой проект', 'WEB');
      await w.change(w.anna.cookie, ofAnna, MONDAY, { status: 'in_progress' });
      await w.change(w.boris.cookie, estimated, MONDAY, { storyPoints: 3 });
      await w.change(w.boris.cookie, deleted, MONDAY, { status: 'in_progress' });
      await w.remove(w.boris.cookie, deleted, MONDAY);
      await w.change(w.boris.cookie, web, MONDAY, { status: 'in_progress' });
      await w.change(w.boris.cookie, today, TUESDAY, { status: 'in_progress' });

      const res = await w.draft(w.boris.cookie, sprintId).expect(200);

      expect(issuesOf(res.body)).toEqual([]);
    });

    it('answers 403 to a member outside the project', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const res = await w.draft(w.gleb.cookie, sprintId).expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_PROJECT_ROLE');
    });

    it('answers 404 for a sprint of another project', async () => {
      const w = await world();
      const web = await w.sprint('WEB');

      const res = await w.draft(w.boris.cookie, web).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
    });
  });
});
