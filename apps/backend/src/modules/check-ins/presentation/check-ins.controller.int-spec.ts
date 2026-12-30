import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  checkInDigestResponseSchema,
  checkInDraftResponseSchema,
  checkInIssuesUnavailableDetailsSchema,
  checkInSchema,
  issueHistoryResponseSchema,
  myCheckInResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD } from '../../../../test/auth-helpers.js';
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
    const digest = (cookie: string[], sprintId: string, { at = MONDAY, key = 'TKT' } = {}) =>
      kit.send('get', `${base(key)}/${sprintId}/check-ins`, cookie).set('X-Takt-Now', at);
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

    /** An issue of the sprint, put there straight in the database. */
    const sprintIssue = async (
      sprintId: string,
      title: string,
      {
        status = 'in_progress' as const,
        key = 'TKT',
      }: { status?: 'in_progress' | 'done'; key?: string } = {},
    ) => {
      const ref = await issue(title, key);
      const row = await kit.prisma.issue.findFirstOrThrow({
        where: { organizationId: org.id, title, number: Number(ref.split('-')[1]) },
      });
      await kit.prisma.issue.update({
        where: { id: row.id },
        data: { sprintId, status, completedAt: status === 'done' ? new Date(EARLIER) : null },
      });
      // The scope record of the issue, without which it cannot leave the active sprint.
      await kit.prisma.sprintIssue.create({
        data: {
          sprintId,
          issueId: row.id,
          organizationId: org.id,
          addedAt: new Date(EARLIER),
          committed: true,
        },
      });
      return { id: row.id, key: ref, title };
    };

    const borisInProject = { add: addBorisToProject, remove: removeBorisFromProject };
    const people = { anna, boris, vera, gleb, borisInProject, borisMembershipId };
    const unblock = (cookie: string[], ref: string) =>
      kit.send('delete', `${issues(ref.split('-')[0]!)}/${ref}/blocker`, cookie).expect(200);
    const block = (cookie: string[], ref: string, body: object) =>
      kit
        .send('put', `${issues('TKT')}/${ref}/blocker`, cookie)
        .send(body)
        .expect(200);
    const rowOf = (id: string) => kit.prisma.issue.findUniqueOrThrow({ where: { id } });
    /** The history of the issue without the events that did not block it. */
    const blocksOf = async (ref: string) => {
      const res = await kit.send('get', `${issues('TKT')}/${ref}/history`, anna.cookie).expect(200);
      return issueHistoryResponseSchema.parse(res.body).filter((entry) => entry.kind === 'blocked');
    };
    const helpers = {
      block,
      rowOf,
      blocksOf,
      sprint,
      send,
      mine,
      digest,
      draft,
      issue,
      sprintIssue,
      change,
      remove,
      unblock,
    };
    return { org, ...people, ...helpers, stored };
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

    it('answers 400 to issues without a short blockers text and saves nothing', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const login = await w.sprintIssue(sprintId, 'Форма входа');

      for (const blockersText of [null, '   ', 'а'.repeat(501)]) {
        const body = { ...ANSWERS, blockersText, linkedIssueIds: [login.id] };
        await w.send(w.boris.cookie, sprintId, { body }).expect(400);
      }

      expect(await w.stored(sprintId)).toEqual([]);
      expect(await w.rowOf(login.id)).toMatchObject({ isBlocked: false });
    });

    it('answers 400 to 11 issues or one issue twice and saves nothing', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const login = await w.sprintIssue(sprintId, 'Форма входа');
      const eleven = Array.from({ length: 11 }, () => randomUUID());

      for (const linkedIssueIds of [eleven, [login.id, login.id]]) {
        await w
          .send(w.boris.cookie, sprintId, { body: { ...ANSWERS, linkedIssueIds } })
          .expect(400);
      }

      expect(await w.stored(sprintId)).toEqual([]);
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

  describe('POST /sprints/:sprintId/check-ins with linked issues', () => {
    const blockedWith = (...linkedIssueIds: string[]) => ({
      body: { ...ANSWERS, blockersText: 'Жду доступ к серверу', linkedIssueIds },
    });

    /** `TKT-1` and `TKT-2` in progress in the active sprint. */
    const twoIssues = async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const first = await w.sprintIssue(sprintId, 'Форма входа');
      const second = await w.sprintIssue(sprintId, 'Описать API');
      return { w, sprintId, first, second };
    };

    it('blocks each issue with the blockers text and writes the author to its history', async () => {
      const { w, sprintId, first, second } = await twoIssues();

      const res = await w
        .send(w.boris.cookie, sprintId, blockedWith(first.id, second.id))
        .expect(201);

      expect(checkInSchema.parse(res.body).linkedIssues).toEqual([first, second]);
      for (const issue of [first, second]) {
        expect(await w.rowOf(issue.id)).toMatchObject({
          isBlocked: true,
          blockedReason: 'Жду доступ к серверу',
          blockedByIssueId: null,
          status: 'in_progress',
        });
        expect(await w.blocksOf(issue.key)).toMatchObject([
          {
            actor: { name: 'Борис' },
            blocker: { reason: 'Жду доступ к серверу', blockingIssue: null },
          },
        ]);
      }
    });

    it('blocks no issue for a blockers text without linked issues', async () => {
      const { w, sprintId, first } = await twoIssues();

      await w.send(w.boris.cookie, sprintId).expect(201);

      expect(await w.rowOf(first.id)).toMatchObject({ isBlocked: false });
    });

    it('blocks nothing with a second check-in of the day', async () => {
      const { w, sprintId, first } = await twoIssues();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w.send(w.boris.cookie, sprintId, blockedWith(first.id)).expect(409);

      expect(codeOf(res.body)).toBe('CHECK_IN_ALREADY_SENT');
      expect(await w.rowOf(first.id)).toMatchObject({ isBlocked: false });
    });

    it('links a blocked issue and keeps its reason, blocking issue and history', async () => {
      const { w, sprintId, first, second } = await twoIssues();
      const blocking = await w.sprintIssue(sprintId, 'Выдать ключи');
      await w.block(w.anna.cookie, first.key, {
        reason: 'Нужны ключи',
        blockingIssueId: blocking.id,
      });
      const before = await w.blocksOf(first.key);

      const res = await w
        .send(w.boris.cookie, sprintId, blockedWith(first.id, second.id))
        .expect(201);

      expect(checkInSchema.parse(res.body).linkedIssues).toEqual([first, second]);
      expect(await w.rowOf(first.id)).toMatchObject({
        blockedReason: 'Нужны ключи',
        blockedByIssueId: blocking.id,
      });
      expect(await w.blocksOf(first.key)).toEqual(before);
      expect(await w.rowOf(second.id)).toMatchObject({
        blockedReason: 'Жду доступ к серверу',
      });
    });

    it('refuses the whole check-in and names the deleted, done and moved issues', async () => {
      const { w, sprintId, first, second } = await twoIssues();
      const done = await w.sprintIssue(sprintId, 'Готовая', { status: 'done' });
      const moved = await w.sprintIssue(sprintId, 'Убранная');
      await w.remove(w.anna.cookie, second.key, MONDAY);
      await kit.prisma.issue.update({ where: { id: moved.id }, data: { sprintId: null } });

      const res = await w
        .send(w.boris.cookie, sprintId, blockedWith(first.id, second.id, done.id, moved.id))
        .expect(409);

      expect(codeOf(res.body)).toBe('CHECK_IN_ISSUES_UNAVAILABLE');
      expect(checkInIssuesUnavailableDetailsSchema.parse(res.body.details)).toEqual({
        issueIds: [second.id, done.id, moved.id],
      });
      expect(await w.stored(sprintId)).toEqual([]);
      expect(await w.rowOf(first.id)).toMatchObject({ isBlocked: false });
      expect(await w.blocksOf(first.key)).toEqual([]);

      await w.send(w.boris.cookie, sprintId, blockedWith(first.id)).expect(201);

      expect(await w.rowOf(first.id)).toMatchObject({ isBlocked: true });
    });

    it('refuses an issue of another project', async () => {
      const { w, sprintId } = await twoIssues();
      const web = await w.sprint('WEB');
      const other = await w.sprintIssue(web, 'Другой проект', { key: 'WEB' });

      const res = await w.send(w.boris.cookie, sprintId, blockedWith(other.id)).expect(409);

      expect(codeOf(res.body)).toBe('CHECK_IN_ISSUES_UNAVAILABLE');
      expect(await w.rowOf(other.id)).toMatchObject({ isBlocked: false });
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

    /** Boris sends a check-in that names the second issue and then the first one. */
    const sentWithTwoIssues = async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const first = await w.sprintIssue(sprintId, 'Форма входа');
      const second = await w.sprintIssue(sprintId, 'Описать API');
      const body = { ...ANSWERS, linkedIssueIds: [second.id, first.id] };
      const sent = await w.send(w.boris.cookie, sprintId, { body }).expect(201);
      return { w, sprintId, first, second, sent: checkInSchema.parse(sent.body) };
    };

    it('gives the linked issues in the order of the choice with their current titles', async () => {
      const { w, sprintId, first, second, sent } = await sentWithTwoIssues();
      expect(sent.linkedIssues).toEqual([second, first]);
      await w.change(w.anna.cookie, first.key, MONDAY, { title: 'Вход по паролю' });
      await w.unblock(w.anna.cookie, first.key);

      const res = await w.mine(w.boris.cookie, sprintId).expect(200);

      expect(bodyOf(res.body).checkIn?.linkedIssues).toEqual([
        second,
        { ...first, title: 'Вход по паролю' },
      ]);
    });

    it('leaves a deleted issue out of the linked issues', async () => {
      const { w, sprintId, first, second } = await sentWithTwoIssues();
      await w.remove(w.anna.cookie, first.key, MONDAY);

      const res = await w.mine(w.boris.cookie, sprintId).expect(200);

      expect(bodyOf(res.body).checkIn?.linkedIssues).toEqual([second]);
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

  describe('GET /sprints/:sprintId/check-ins', () => {
    const digestOf = (body: unknown) => checkInDigestResponseSchema.parse(body);

    it('gives the check-ins of today with names, answers and confidence in the order of sending', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId, { at: '2027-01-11T07:00:00Z' }).expect(201);
      await w
        .send(w.anna.cookie, sprintId, {
          body: { ...ANSWERS, doneText: 'Описала API', confidence: 5 },
          at: '2027-01-11T08:00:00Z',
        })
        .expect(201);

      const res = await w.digest(w.anna.cookie, sprintId).expect(200);

      expect(digestOf(res.body)).toMatchObject({
        date: '2027-01-11',
        isWorkingDay: true,
        checkIns: [
          { author: { name: 'Борис' }, checkIn: { ...ANSWERS, sprintId } },
          { author: { name: 'Анна' }, checkIn: { doneText: 'Описала API', confidence: 5 } },
        ],
        averageConfidence: 4.5,
      });
    });

    type World = Awaited<ReturnType<typeof world>>;

    const addToProject = async (w: World, email: string, role: 'member' | 'viewer') => {
      await kit
        .send('post', `/api/organizations/${w.org.id}/projects/TKT/members`, w.anna.cookie)
        .send({
          membershipId: await kit.membershipIdOf(w.org.id, email),
          role,
          ...(role === 'member' && { scrumRole: 'developer' }),
        })
        .expect(201);
    };
    const setWorkingDays = (w: World, workingDays: number[]) =>
      kit
        .send('patch', `/api/organizations/${w.org.id}`, w.anna.cookie)
        .send({ workingDays })
        .expect(200);
    const read = async (w: World, sprintId: string, options: { at?: string } = {}) =>
      digestOf((await w.digest(w.anna.cookie, sprintId, options).expect(200)).body);
    const authorsOf = (body: ReturnType<typeof digestOf>) =>
      body.checkIns.map((entry) => entry.author?.name ?? null);
    const missingOf = (body: ReturnType<typeof digestOf>) => body.missing.map((user) => user.name);

    it('leaves out the check-ins of other days and other sprints', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const web = await w.sprint('WEB');
      await w.send(w.boris.cookie, sprintId, { at: FRIDAY }).expect(201);
      await w.send(w.anna.cookie, web, { key: 'WEB' }).expect(201);

      expect((await read(w, sprintId)).checkIns).toEqual([]);
    });

    it('names the linked issues by their current titles and leaves deleted ones out', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const first = await w.sprintIssue(sprintId, 'Форма входа');
      const second = await w.sprintIssue(sprintId, 'Описать API');
      await w
        .send(w.boris.cookie, sprintId, {
          body: { ...ANSWERS, linkedIssueIds: [second.id, first.id] },
        })
        .expect(201);
      await w
        .send(w.anna.cookie, sprintId, {
          body: { ...ANSWERS, linkedIssueIds: [first.id] },
          at: '2027-01-11T08:00:00Z',
        })
        .expect(201);
      await w.change(w.anna.cookie, first.key, MONDAY, { title: 'Вход по паролю' });
      await w.remove(w.anna.cookie, second.key, MONDAY);

      const body = await read(w, sprintId);

      const renamed = { ...first, title: 'Вход по паролю' };
      expect(body.checkIns.map((entry) => entry.checkIn.linkedIssues)).toEqual([
        [renamed],
        [renamed],
      ]);
    });

    it('names the members who did not check in by name', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await addToProject(w, w.vera.email, 'member');
      await w.send(w.boris.cookie, sprintId).expect(201);

      const body = await read(w, sprintId);

      expect(missingOf(body)).toEqual(['Анна', 'Вера']);
      expect(authorsOf(body)).toEqual(['Борис']);
    });

    it('expects neither a Viewer of the project nor a Member outside it', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await addToProject(w, w.gleb.email, 'viewer');
      const petr = await kit.signUp({ name: 'Пётр' });
      await kit.addMember(w.org.id, petr.email, 'member');

      expect(missingOf(await read(w, sprintId))).toEqual(['Анна', 'Борис']);
    });

    it('names an Admin outside the project only after the check-in', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      const before = await read(w, sprintId);
      await w.send(w.vera.cookie, sprintId).expect(201);
      const after = await read(w, sprintId);

      expect(authorsOf(before)).toEqual([]);
      expect(missingOf(before)).toEqual(['Анна', 'Борис']);
      expect(authorsOf(after)).toEqual(['Вера']);
      expect(missingOf(after)).toEqual(['Анна', 'Борис']);
    });

    it('expects an Admin of the organization who is a Viewer of the project', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await addToProject(w, w.vera.email, 'viewer');

      expect(missingOf(await read(w, sprintId))).toEqual(['Анна', 'Борис', 'Вера']);
    });

    it('averages the check-ins of today without rounding', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const withConfidence = (confidence: number) => ({ body: { ...ANSWERS, confidence } });
      await w.send(w.boris.cookie, sprintId, { ...withConfidence(1), at: FRIDAY }).expect(201);
      await w.send(w.anna.cookie, sprintId, withConfidence(5)).expect(201);
      await w.send(w.boris.cookie, sprintId, withConfidence(4)).expect(201);
      await w.send(w.vera.cookie, sprintId, withConfidence(4)).expect(201);

      expect((await read(w, sprintId)).averageConfidence).toBe(13 / 3);
    });

    it('has no average while nobody checked in today', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId, { at: FRIDAY }).expect(201);

      expect((await read(w, sprintId)).averageConfidence).toBeNull();
    });

    it('has an empty trend and expects everyone in a sprint without check-ins', async () => {
      const w = await world();
      const sprintId = await w.sprint();

      expect(await read(w, sprintId)).toMatchObject({
        checkIns: [],
        missing: [{ name: 'Анна' }, { name: 'Борис' }],
        averageConfidence: null,
        trend: [],
      });
    });

    it('gives the trend with a skipped working day and without the weekend', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      const thursday = '2027-01-07T07:00:00Z';
      const withConfidence = (confidence: number, at: string) => ({
        body: { ...ANSWERS, confidence },
        at,
      });
      await w.send(w.boris.cookie, sprintId, withConfidence(5, thursday)).expect(201);
      await w.send(w.anna.cookie, sprintId, withConfidence(4, thursday)).expect(201);
      await w.send(w.boris.cookie, sprintId, withConfidence(3, MONDAY)).expect(201);

      expect((await read(w, sprintId)).trend).toEqual([
        { date: '2027-01-07', averageConfidence: 4.5 },
        { date: '2027-01-08', averageConfidence: null },
        { date: '2027-01-11', averageConfidence: 3 },
      ]);
    });

    it('keeps in the trend a day with check-ins that is no longer a working day', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await setWorkingDays(w, [1, 2, 3, 4, 5, 6]);
      await w
        .send(w.boris.cookie, sprintId, { body: { ...ANSWERS, confidence: 2 }, at: SATURDAY })
        .expect(201);
      await setWorkingDays(w, [1, 2, 3, 4, 5]);

      expect((await read(w, sprintId)).trend).toEqual([
        { date: '2027-01-09', averageConfidence: 2 },
        { date: '2027-01-11', averageConfidence: null },
      ]);
    });

    it('gives only the trend on Sunday', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId, { at: FRIDAY }).expect(201);

      expect(await read(w, sprintId, { at: SUNDAY })).toEqual({
        date: '2027-01-10',
        isWorkingDay: false,
        checkIns: [],
        missing: [],
        averageConfidence: null,
        trend: [{ date: '2027-01-08', averageConfidence: 4 }],
      });
    });

    const lowConfidence = { body: { ...ANSWERS, confidence: 2 } };

    it('keeps the check-in of a person removed from the project and the organization', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId, lowConfidence).expect(201);
      await w.borisInProject.remove();
      await kit
        .send(
          'delete',
          `/api/organizations/${w.org.id}/members/${w.borisMembershipId}`,
          w.anna.cookie,
        )
        .expect(204);

      const body = await read(w, sprintId);

      expect(authorsOf(body)).toEqual(['Борис']);
      expect(missingOf(body)).toEqual(['Анна']);
      expect(body.averageConfidence).toBe(2);
      expect(body.trend).toEqual([{ date: '2027-01-11', averageConfidence: 2 }]);
    });

    it('keeps the check-in of a deleted account without an author', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId, lowConfidence).expect(201);
      await kit.send('delete', '/api/me', w.boris.cookie).send({ password: PASSWORD }).expect(204);

      const body = await read(w, sprintId);

      expect(body.checkIns).toMatchObject([{ author: null, checkIn: { confidence: 2 } }]);
      expect(body.averageConfidence).toBe(2);
    });

    it('does not name a person who left the project before the check-in', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.borisInProject.remove();

      const body = await read(w, sprintId);

      expect(authorsOf(body)).toEqual([]);
      expect(missingOf(body)).toEqual(['Анна']);
    });

    it.each(['planned', 'completed'] as const)('answers 409 for a %s sprint', async (status) => {
      const w = await world();
      const sprintId = await w.sprint('TKT', status);

      const res = await w.digest(w.anna.cookie, sprintId).expect(409);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_ACTIVE');
    });

    it('answers 404 for a sprint of another project', async () => {
      const w = await world();
      const web = await w.sprint('WEB');

      const res = await w.digest(w.anna.cookie, web).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
    });

    it('lets a Member outside the project read the answers, but not his own check-in', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await w.send(w.boris.cookie, sprintId).expect(201);

      const res = await w.digest(w.gleb.cookie, sprintId).expect(200);

      expect(digestOf(res.body).checkIns).toMatchObject([
        { author: { name: 'Борис' }, checkIn: ANSWERS },
      ]);
      const mine = await w.mine(w.gleb.cookie, sprintId).expect(403);
      expect(codeOf(mine.body)).toBe('FORBIDDEN_PROJECT_ROLE');
    });
  });

  describe('a text that cannot be stored', () => {
    it.each(['doneText', 'planText', 'blockersText'])(
      'answers 400 for NUL in %s and saves no check-in',
      async (field) => {
        const w = await world();
        const sprintId = await w.sprint();

        await w
          .send(w.boris.cookie, sprintId, { body: { ...ANSWERS, [field]: 'а\u0000б' } })
          .expect(400);

        expect(await w.stored(sprintId)).toEqual([]);
        await w.send(w.boris.cookie, sprintId, { body: { ...ANSWERS, [field]: 'аб' } }).expect(201);
      },
    );
  });
});
