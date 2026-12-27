import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, boardResponseSchema, issueHistoryResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';

describe('sprint board (integration)', () => {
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
   * "Acme" with the Owner Anna, Lead of `TKT` and `WEB`. Boris is a Member of `TKT` and a Developer,
   * Gleb is a Member of "Acme" outside the projects (an implicit Viewer), Vera is a second Owner
   * outside the projects. `TKT` has the active "Спринт 1" with `TKT-1` (todo), `TKT-2` (blocked)
   * and `TKT-7` (backlog), the issue `TKT-4` in the backlog and `TKT-5` in the planned "Спринт 2".
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [boris, gleb, vera] = await Promise.all(
      ['Борис', 'Глеб', 'Вера'].map((name) => kit.signUp({ name })),
    );
    for (const user of [boris!, gleb!, vera!]) await kit.addMember(org.id, user.email, 'member');
    await kit.prisma.membership.updateMany({
      where: { id: await kit.membershipIdOf(org.id, vera!.email) },
      data: { role: 'owner' },
    });
    const orgUrl = `/api/organizations/${org.id}`;
    for (const key of ['TKT', 'WEB']) {
      await kit
        .send('post', `${orgUrl}/projects`, anna.cookie)
        .send({ name: key, key })
        .expect(201);
    }
    await kit
      .send('post', `${orgUrl}/projects/TKT/members`, anna.cookie)
      .send({
        membershipId: await kit.membershipIdOf(org.id, boris!.email),
        role: 'member',
        scrumRole: 'developer',
      })
      .expect(201);
    const url = (key = 'TKT') => `${orgUrl}/projects/${key}`;
    const createIssues = async (key: string, count: number) => {
      for (let n = 1; n <= count; n++) {
        await kit
          .send('post', `${url(key)}/issues`, anna.cookie)
          .send({
            type: n === 2 ? 'bug' : 'story',
            title: `Задача ${n}`,
            storyPoints: n === 2 ? undefined : 5,
          })
          .expect(201);
      }
    };
    const plan = async (key: string, name: string, start: boolean, ...numbers: number[]) => {
      const created = await kit
        .send('post', `${url(key)}/sprints`, anna.cookie)
        .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      await kit.prisma.issue.updateMany({
        where: { organizationId: org.id, project: { key }, number: { in: numbers } },
        data: { sprintId: created.body.id },
      });
      if (start) {
        await kit
          .send('post', `${url(key)}/sprints/${created.body.id}/start`, anna.cookie)
          .send({ goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(200);
      }
      return created.body.id as string;
    };
    const setStatus = (key: string, number: number, status: 'backlog' | 'todo' | 'review') =>
      kit.prisma.issue.updateMany({
        where: { organizationId: org.id, project: { key }, number },
        data: { status },
      });
    const issueRow = (key: string, number: number) =>
      kit.prisma.issue.findFirstOrThrow({
        where: { organizationId: org.id, project: { key }, number },
      });
    const board = (cookie: string[], key = 'TKT') => kit.send('get', `${url(key)}/board`, cookie);
    const move = (cookie: string[], ref: string, body: object, key = 'TKT') =>
      kit.send('put', `${url(key)}/issues/${ref}/board-status`, cookie).send(body);
    const history = (cookie: string[], ref = 'TKT-1') =>
      kit.send('get', `${url()}/issues/${ref}/history`, cookie).expect(200);
    const userId = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    return {
      org,
      anna,
      boris: boris!,
      gleb: gleb!,
      vera: vera!,
      url,
      createIssues,
      plan,
      setStatus,
      issueRow,
      board,
      move,
      history,
      userId,
    };
  };

  /** The standard `TKT` of the header comment. */
  const boardWorld = async () => {
    const w = await world();
    await w.createIssues('TKT', 5);
    await w.createIssues('TKT', 2);
    await w.plan('TKT', 'Спринт 1', true, 1, 2, 7);
    await w.plan('TKT', 'Спринт 2', false, 5);
    await w.setStatus('TKT', 1, 'todo');
    await w.setStatus('TKT', 2, 'todo');
    return w;
  };

  describe('GET /board', () => {
    it('answers 200 with the active sprint, the issues, the assignee, the labels and the blocker', async () => {
      const w = await boardWorld();
      const annaId = await w.userId(w.anna.email);
      const label = await kit
        .send('post', `${w.url()}/labels`, w.anna.cookie)
        .send({ name: 'frontend' })
        .expect(201);
      await kit.prisma.issue.updateMany({
        where: { organizationId: w.org.id, project: { key: 'TKT' }, number: 1 },
        data: { assigneeId: annaId, status: 'in_progress', priority: 'high' },
      });
      await kit.prisma.issueLabel.create({
        data: {
          issueId: (await w.issueRow('TKT', 1)).id,
          labelId: label.body.id,
          organizationId: w.org.id,
        },
      });
      await kit
        .send('put', `${w.url()}/issues/TKT-2/blocker`, w.anna.cookie)
        .send({ reason: 'Ждём API', blockingIssueId: null })
        .expect(200);

      const res = await w.board(w.anna.cookie).expect(200);

      const body = boardResponseSchema.parse(res.body);
      expect(body.sprint).toMatchObject({
        name: 'Спринт 1',
        status: 'active',
        goal: 'Запустить онбординг',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      });
      expect(body.issues.map((issue) => issue.key)).toEqual(['TKT-1', 'TKT-2', 'TKT-7']);
      expect(body.issues[0]).toMatchObject({
        key: 'TKT-1',
        type: 'story',
        status: 'in_progress',
        priority: 'high',
        storyPoints: 5,
        assignee: { userId: annaId, name: 'Анна', avatarUrl: null },
        labels: [{ id: label.body.id, name: 'frontend' }],
        blocker: null,
      });
      expect(body.issues[1]).toMatchObject({
        key: 'TKT-2',
        type: 'bug',
        storyPoints: null,
        assignee: null,
        labels: [],
        blocker: { reason: 'Ждём API', blockingIssue: null },
      });
    });

    it('answers the id of the epic of an issue and null for an issue without an epic', async () => {
      const w = await boardWorld();
      const epic = await kit
        .send('post', `${w.url()}/issues`, w.anna.cookie)
        .send({ type: 'epic', title: 'Эпик' })
        .expect(201);
      await kit.prisma.issue.updateMany({
        where: { organizationId: w.org.id, project: { key: 'TKT' }, number: 1 },
        data: { parentId: epic.body.id },
      });

      const body = boardResponseSchema.parse((await w.board(w.anna.cookie).expect(200)).body);

      expect(body.issues.slice(0, 2).map((issue) => issue.epicId)).toEqual([epic.body.id, null]);
    });

    it('does not list the issues of the backlog or of the planned sprint', async () => {
      const w = await boardWorld();

      const body = boardResponseSchema.parse((await w.board(w.anna.cookie).expect(200)).body);

      expect(body.issues.map((issue) => issue.key)).not.toContain('TKT-4');
      expect(body.issues.map((issue) => issue.key)).not.toContain('TKT-5');
    });

    it('lists an issue with the status backlog that is in the active sprint', async () => {
      const w = await boardWorld();

      const body = boardResponseSchema.parse((await w.board(w.anna.cookie).expect(200)).body);

      expect(body.issues.find((issue) => issue.key === 'TKT-7')?.status).toBe('backlog');
    });

    it('answers 200 with no sprint and no issues for a project without sprints', async () => {
      const w = await world();

      const res = await w.board(w.anna.cookie, 'WEB').expect(200);

      expect(res.body).toEqual({ sprint: null, issues: [] });
    });

    it('answers 200 with no sprint and no issues for a project with only a planned sprint', async () => {
      const w = await world();
      await w.createIssues('TKT', 2);
      await w.plan('TKT', 'Спринт 1', false, 1, 2);

      const res = await w.board(w.anna.cookie).expect(200);

      expect(res.body).toEqual({ sprint: null, issues: [] });
    });

    it('lets a Member of "Acme" outside the project read the board', async () => {
      const w = await boardWorld();

      const body = boardResponseSchema.parse((await w.board(w.gleb.cookie).expect(200)).body);

      expect(body.sprint?.status).toBe('active');
    });

    it('answers 404 ORGANIZATION_NOT_FOUND outside the organization', async () => {
      const w = await boardWorld();
      const outsider = await kit.signUp({ name: 'Чужой' });

      const res = await w.board(outsider.cookie).expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });
  });

  describe('GET /board: issues without movement', () => {
    const MONDAY = '2027-01-04T10:00:00Z';

    /**
     * "Acme" with the given time zone and working days. `TKT-1` to `TKT-5` are in the active
     * sprint in `todo`, and `TKT-7` is in it with the status `backlog`.
     */
    const agingWorld = async (timezone = 'UTC', workingDays = [1, 2, 3, 4, 5]) => {
      const w = await world();
      await kit.prisma.organization.update({
        where: { id: w.org.id },
        data: { timezone, workingDays: WorkingDays.fromDays(workingDays).toMask() },
      });
      await w.createIssues('TKT', 7);
      await w.plan('TKT', 'Спринт 1', true, 1, 2, 3, 4, 5, 7);
      for (const number of [1, 2, 3, 4, 5]) await w.setStatus('TKT', number, 'todo');
      const moveAt = (ref: string, status: string, at: string) =>
        w.move(w.boris.cookie, ref, { status }).set('X-Takt-Now', at).expect(204);
      /** The aging of the issues by key, as the reader sees it at the moment. */
      const agingAt = async (at: string, cookie = w.anna.cookie) => {
        const res = await w.board(cookie).set('X-Takt-Now', at).expect(200);
        const { issues } = boardResponseSchema.parse(res.body);
        return Object.fromEntries(issues.map((issue) => [issue.key, issue.aging]));
      };
      return { ...w, moveAt, agingAt };
    };

    it('marks an issue from the third working day and makes the mark stronger each day', async () => {
      const w = await agingWorld();
      await w.moveAt('TKT-1', 'in_progress', MONDAY);

      const days = ['06', '07', '08', '11', '12'];
      const marks = [];
      for (const day of days) marks.push((await w.agingAt(`2027-01-${day}T10:00:00Z`))['TKT-1']);

      expect(marks).toEqual([
        null,
        { days: 3, level: 'low' },
        { days: 4, level: 'medium' },
        { days: 5, level: 'high' },
        { days: 6, level: 'high' },
      ]);
    });

    it('does not count the weekend', async () => {
      const w = await agingWorld();
      await w.moveAt('TKT-2', 'review', '2027-01-05T10:00:00Z');

      expect((await w.agingAt('2027-01-08T10:00:00Z'))['TKT-2']?.days).toBe(3);
      expect((await w.agingAt('2027-01-09T10:00:00Z'))['TKT-2']?.days).toBe(3);
      expect((await w.agingAt('2027-01-11T10:00:00Z'))['TKT-2']?.days).toBe(4);
    });

    it('counts Saturday in an organization that works from Monday to Saturday', async () => {
      const w = await agingWorld('UTC', [1, 2, 3, 4, 5, 6]);
      await w.moveAt('TKT-1', 'in_progress', '2027-01-07T10:00:00Z');

      expect((await w.agingAt('2027-01-11T10:00:00Z'))['TKT-1']?.days).toBe(3);
    });

    it('takes today in the time zone of the organization', async () => {
      const w = await agingWorld('Europe/Moscow');
      await w.moveAt('TKT-1', 'in_progress', MONDAY);

      // 7 January 00:30 in Moscow.
      expect((await w.agingAt('2027-01-06T21:30:00Z'))['TKT-1']?.days).toBe(3);
    });

    it('does not mark an issue that is not in work', async () => {
      const w = await agingWorld();
      for (const [number, status] of [
        [3, 'todo'],
        [4, 'done'],
        [7, 'backlog'],
      ] as const) {
        await kit.prisma.issue.updateMany({
          where: { organizationId: w.org.id, project: { key: 'TKT' }, number },
          data: {
            status,
            statusChangedAt: new Date(MONDAY),
            completedAt: status === 'done' ? new Date(MONDAY) : null,
          },
        });
      }

      const aging = await w.agingAt('2027-01-11T10:00:00Z');

      expect(aging).toMatchObject({ 'TKT-3': null, 'TKT-4': null, 'TKT-7': null });
    });

    it('counts anew after a move and keeps the days after an edit and a block', async () => {
      const w = await agingWorld();
      await w.moveAt('TKT-1', 'in_progress', MONDAY);
      await w.moveAt('TKT-2', 'in_progress', MONDAY);
      const monday = '2027-01-11T10:00:00Z';
      const before = await w.agingAt(monday);

      await w.moveAt('TKT-1', 'review', monday);
      await kit
        .send('patch', `${w.url()}/issues/TKT-2`, w.boris.cookie)
        .set('X-Takt-Now', monday)
        .send({ priority: 'urgent' })
        .expect(200);
      await kit
        .send('put', `${w.url()}/issues/TKT-2/blocker`, w.boris.cookie)
        .set('X-Takt-Now', monday)
        .send({ reason: 'Ждём API', blockingIssueId: null })
        .expect(200);
      const after = await w.agingAt(monday);

      expect([before['TKT-1']?.days, before['TKT-2']?.days]).toEqual([5, 5]);
      expect(after['TKT-1']).toBeNull();
      expect(after['TKT-2']).toEqual({ days: 5, level: 'high' });
    });

    it('shows the mark to a Viewer', async () => {
      const w = await agingWorld();
      await w.moveAt('TKT-1', 'in_progress', MONDAY);

      const aging = await w.agingAt('2027-01-07T10:00:00Z', w.gleb.cookie);

      expect(aging['TKT-1']).toEqual({ days: 3, level: 'low' });
    });
  });

  describe('PUT /issues/:issueRef/board-status', () => {
    it('moves an issue of the active sprint with 204', async () => {
      const w = await boardWorld();

      await w.move(w.anna.cookie, 'TKT-1', { status: 'in_progress' }).expect(204);

      expect((await w.issueRow('TKT', 1)).status).toBe('in_progress');
    });

    it('moves an issue with the status backlog to todo', async () => {
      const w = await boardWorld();

      await w.move(w.anna.cookie, 'TKT-7', { status: 'todo' }).expect(204);

      expect((await w.issueRow('TKT', 7)).status).toBe('todo');
    });

    it('writes the status entry with the author to the history', async () => {
      const w = await boardWorld();
      await w.setStatus('TKT', 1, 'review');

      await w.move(w.boris.cookie, 'TKT-1', { status: 'done' }).expect(204);

      const entries = issueHistoryResponseSchema.parse((await w.history(w.anna.cookie)).body);
      const last = entries.at(-1);
      expect(last?.kind === 'updated' && last.change).toEqual({
        field: 'status',
        from: 'review',
        to: 'done',
      });
      expect(last?.actor).toMatchObject({ userId: await w.userId(w.boris.email), name: 'Борис' });
    });

    it('answers 204 and writes no history entry when the status is the same', async () => {
      const w = await boardWorld();
      await w.setStatus('TKT', 1, 'review');
      const before = issueHistoryResponseSchema.parse((await w.history(w.anna.cookie)).body);

      await w.move(w.anna.cookie, 'TKT-1', { status: 'review' }).expect(204);

      const after = issueHistoryResponseSchema.parse((await w.history(w.anna.cookie)).body);
      expect(after).toEqual(before);
    });

    it('sets completed_at when the issue moves to done and clears it when it moves to in_progress', async () => {
      const w = await boardWorld();

      await w.move(w.anna.cookie, 'TKT-1', { status: 'done' }).expect(204);
      const done = await w.issueRow('TKT', 1);
      await w.move(w.anna.cookie, 'TKT-1', { status: 'in_progress' }).expect(204);
      const reopened = await w.issueRow('TKT', 1);

      expect(done.status).toBe('done');
      expect(done.completedAt).toBeInstanceOf(Date);
      expect(reopened.completedAt).toBeNull();
    });

    it.each(['backlog', 'closed'])(
      'answers 400 for the status %s and keeps the status',
      async (status) => {
        const w = await boardWorld();

        await w.move(w.anna.cookie, 'TKT-1', { status }).expect(400);

        expect((await w.issueRow('TKT', 1)).status).toBe('todo');
      },
    );

    it('answers 409 ISSUE_NOT_ON_BOARD for an issue of the backlog and keeps its status', async () => {
      const w = await boardWorld();

      const res = await w.move(w.anna.cookie, 'TKT-4', { status: 'in_progress' }).expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_ON_BOARD');
      expect((await w.issueRow('TKT', 4)).status).toBe('backlog');
    });

    it('answers 409 ISSUE_NOT_ON_BOARD for an issue of a planned sprint and keeps its status', async () => {
      const w = await boardWorld();

      const res = await w.move(w.anna.cookie, 'TKT-5', { status: 'done' }).expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_ON_BOARD');
      expect((await w.issueRow('TKT', 5)).status).toBe('backlog');
    });

    it('answers 404 ISSUE_NOT_FOUND for an unknown and for a deleted issue', async () => {
      const w = await boardWorld();
      await kit.send('delete', `${w.url()}/issues/TKT-2`, w.anna.cookie).expect(204);

      for (const ref of ['TKT-99', 'TKT-2']) {
        const res = await w.move(w.anna.cookie, ref, { status: 'done' }).expect(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
    });

    it('lets a Developer move an issue', async () => {
      const w = await boardWorld();

      await w.move(w.boris.cookie, 'TKT-1', { status: 'review' }).expect(204);

      expect((await w.issueRow('TKT', 1)).status).toBe('review');
    });

    it('lets an Owner outside the project move an issue of its active sprint', async () => {
      const w = await world();
      await w.createIssues('WEB', 1);
      await w.plan('WEB', 'Спринт 1', true, 1);

      await w.move(w.vera.cookie, 'WEB-1', { status: 'in_progress' }, 'WEB').expect(204);

      expect((await w.issueRow('WEB', 1)).status).toBe('in_progress');
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to a Viewer and keeps the status', async () => {
      const w = await boardWorld();

      const res = await w.move(w.gleb.cookie, 'TKT-1', { status: 'done' }).expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect((await w.issueRow('TKT', 1)).status).toBe('todo');
    });

    it('answers 404 ORGANIZATION_NOT_FOUND outside the organization and keeps the status', async () => {
      const w = await boardWorld();
      const outsider = await kit.signUp({ name: 'Чужой' });

      const res = await w.move(outsider.cookie, 'TKT-1', { status: 'done' }).expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      expect((await w.issueRow('TKT', 1)).status).toBe('todo');
    });
  });
});
