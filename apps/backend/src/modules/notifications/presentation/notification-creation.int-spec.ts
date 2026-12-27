import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { newId } from '../../../shared/domain/id.js';
import { IssueActionHandlers } from '../../issues/application/issue-action-handlers.js';

describe('creation of notifications (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  /** Actions on this issue fail after the handler of the notifications has run. */
  let failingIssueId: string | null = null;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
    // Handlers run in the order of registration, and the modules registered theirs on start.
    app.get(IssueActionHandlers).register(async ({ issueId }) => {
      if (issueId === failingIssueId) throw new Error('A later handler fails');
    });
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with Anna, the Lead of `TKT`, the Members Vera, Boris and Dina, and the issue `TKT-1`. */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [vera, boris, dina] = await Promise.all(
      ['Вера', 'Борис', 'Дина'].map((name) => kit.signUp({ name })),
    );
    const orgUrl = `/api/organizations/${org.id}`;
    await kit
      .send('post', `${orgUrl}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    const projectUrl = `${orgUrl}/projects/TKT`;
    for (const user of [vera!, boris!, dina!]) {
      await kit.addMember(org.id, user.email, 'member');
      await kit
        .send('post', `${projectUrl}/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, user.email), role: 'member' })
        .expect(201);
    }
    await kit
      .send('post', `${projectUrl}/issues`, anna.cookie)
      .send({ type: 'task', title: 'Настроить CI' })
      .expect(201);
    const issueId = (await kit.prisma.issue.findFirstOrThrow({ where: { organizationId: org.id } }))
      .id;
    const userId = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    const ids = {
      anna: await userId(anna.email),
      vera: await userId(vera!.email),
      boris: await userId(boris!.email),
      dina: await userId(dina!.email),
    };
    const change = (body: object, cookie = anna.cookie) =>
      kit.send('patch', `${projectUrl}/issues/TKT-1`, cookie).send(body);
    /** The rows of the table, oldest first. */
    const rows = () =>
      kit.prisma.notification.findMany({
        where: { organizationId: org.id },
        orderBy: { id: 'asc' },
      });
    /** Who got what, oldest first. */
    const received = async () => (await rows()).map(({ userId: to, type }) => ({ to, type }));
    /** Sets up the issue through the API and forgets the notifications of the setup. */
    const given = async (body: object) => {
      await change(body).expect(200);
      await kit.prisma.notification.deleteMany({ where: { organizationId: org.id } });
    };
    return {
      org,
      anna,
      vera: vera!,
      boris: boris!,
      dina: dina!,
      ids,
      issueId,
      projectUrl,
      change,
      rows,
      received,
      given,
    };
  };

  describe('from the issue card', () => {
    it('notifies the new assignee about the assignment', async () => {
      const w = await world();

      await w.change({ assigneeId: w.ids.vera }).expect(200);

      const project = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: w.org.id },
      });
      expect(await w.rows()).toEqual([
        expect.objectContaining({
          organizationId: w.org.id,
          projectId: project.id,
          userId: w.ids.vera,
          actorId: w.ids.anna,
          type: 'issue_assigned',
          entityType: 'issue',
          entityId: w.issueId,
          commentId: null,
          payload: {},
          readAt: null,
        }),
      ]);
    });

    it('notifies only the new assignee when the issue is reassigned', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });

      await w.change({ assigneeId: w.ids.boris }).expect(200);

      expect(await w.received()).toEqual([{ to: w.ids.boris, type: 'issue_assigned' }]);
    });

    it('notifies nobody when the assignee is cleared', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });

      await w.change({ assigneeId: null }).expect(200);

      expect(await w.rows()).toEqual([]);
    });

    it.each([
      ['estimate', { storyPoints: 8 }],
      ['title', { title: 'Описать API входа' }],
    ])('notifies nobody about a new %s of an assigned issue', async (_name, body) => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });

      await w.change(body).expect(200);

      expect(await w.rows()).toEqual([]);
    });

    it('notifies nobody when the removal from the project clears the assignee', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });
      const membershipId = await kit.membershipIdOf(w.org.id, w.vera.email);

      await kit
        .send('delete', `${w.projectUrl}/members/${membershipId}`, w.anna.cookie)
        .expect(204);

      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: w.issueId } });
      expect(issue.assigneeId).toBeNull();
      expect(await w.rows()).toEqual([]);
    });

    it('notifies the assignee about the old and the new status', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera, status: 'todo' });

      await w.change({ status: 'review' }).expect(200);

      expect(await w.rows()).toEqual([
        expect.objectContaining({
          userId: w.ids.vera,
          type: 'issue_status_changed',
          payload: { from: 'todo', to: 'review' },
        }),
      ]);
    });

    it('notifies nobody when the status stays the same', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera, status: 'todo' });

      await w.change({ status: 'todo' }).expect(200);

      expect(await w.rows()).toEqual([]);
    });

    it('gives one notification about the assignment when the status changes with it', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.boris, status: 'todo' });

      await w.change({ assigneeId: w.ids.vera, status: 'in_progress' }).expect(200);

      expect(await w.received()).toEqual([{ to: w.ids.vera, type: 'issue_assigned' }]);
    });

    it('notifies nobody about own actions', async () => {
      const w = await world();

      await w.change({ assigneeId: w.ids.vera }, w.vera.cookie).expect(200);
      await w.change({ status: 'review' }, w.vera.cookie).expect(200);

      expect(await w.rows()).toEqual([]);
    });

    it('leaves no notification of a rejected change', async () => {
      const w = await world();

      await w.change({ assigneeId: w.ids.vera, epicId: newId() }).expect(400);

      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: w.issueId } });
      expect(issue.assigneeId).toBeNull();
      expect(await w.rows()).toEqual([]);
    });

    it('rolls the notification back when the action fails after it was saved', async () => {
      const w = await world();
      const history = () => kit.prisma.activityEvent.count({ where: { issueId: w.issueId } });
      const historyBefore = await history();
      failingIssueId = w.issueId;

      await w.change({ assigneeId: w.ids.vera }).expect(500);

      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: w.issueId } });
      expect(issue.assigneeId).toBeNull();
      expect(await history()).toBe(historyBefore);
      expect(await w.rows()).toEqual([]);
    });
  });

  describe('from the board', () => {
    /** `TKT-1` of Vera in the given status in the active sprint. */
    const onBoard = async (w: Awaited<ReturnType<typeof world>>, status: string) => {
      const created = await kit
        .send('post', `${w.projectUrl}/sprints`, w.anna.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      await kit.prisma.issue.update({
        where: { id: w.issueId },
        data: { sprintId: created.body.id },
      });
      await kit
        .send('post', `${w.projectUrl}/sprints/${created.body.id}/start`, w.anna.cookie)
        .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);
      await w.given({ assigneeId: w.ids.vera, status });
    };
    const move = (w: Awaited<ReturnType<typeof world>>, status: string, cookie = w.anna.cookie) =>
      kit.send('put', `${w.projectUrl}/issues/TKT-1/board-status`, cookie).send({ status });

    it('notifies the assignee when the issue moves to another column', async () => {
      const w = await world();
      await onBoard(w, 'in_progress');

      await move(w, 'done').expect(204);

      expect(await w.rows()).toEqual([
        expect.objectContaining({
          userId: w.ids.vera,
          actorId: w.ids.anna,
          type: 'issue_status_changed',
          entityId: w.issueId,
          payload: { from: 'in_progress', to: 'done' },
        }),
      ]);
    });

    it('notifies nobody about moving the own issue', async () => {
      const w = await world();
      await onBoard(w, 'in_progress');

      await move(w, 'done', w.vera.cookie).expect(204);

      expect(await w.rows()).toEqual([]);
    });
  });

  describe('of a new comment', () => {
    const mention = (id: string) => ({ type: 'mention', attrs: { id, label: 'Имя' } });
    const body = (...inline: object[]) => ({
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, ...inline] }],
      },
    });
    const comment = async (
      w: Awaited<ReturnType<typeof world>>,
      inline: object[] = [],
      cookie = w.anna.cookie,
    ) => {
      const response = await kit
        .send('post', `${w.projectUrl}/issues/TKT-1/comments`, cookie)
        .send(body(...inline))
        .expect(201);
      return response.body.id as string;
    };

    it('notifies each mentioned member once', async () => {
      const w = await world();

      const commentId = await comment(w, [
        mention(w.ids.vera),
        mention(w.ids.vera),
        mention(w.ids.dina),
      ]);

      const rows = await w.rows();
      expect(rows.map(({ userId, type }) => ({ userId, type }))).toEqual([
        { userId: w.ids.vera, type: 'comment_mention' },
        { userId: w.ids.dina, type: 'comment_mention' },
      ]);
      expect(rows.every((row) => row.commentId === commentId && row.entityId === w.issueId)).toBe(
        true,
      );
    });

    it('does not notify a mentioned user who is not a member of the project', async () => {
      const w = await world();
      const owner = await kit.signUp({ name: 'Глеб' });
      await kit.addMember(w.org.id, owner.email, 'member');
      await kit.prisma.membership.updateMany({
        where: { id: await kit.membershipIdOf(w.org.id, owner.email) },
        data: { role: 'owner' },
      });
      const { id } = await kit.prisma.user.findFirstOrThrow({ where: { email: owner.email } });

      await comment(w, [mention(id)]);

      expect(await w.rows()).toEqual([]);
    });

    it('notifies the assignee about a comment, and not the reporter', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.boris });

      const commentId = await comment(w, [], w.vera.cookie);

      expect(await w.rows()).toEqual([
        expect.objectContaining({
          userId: w.ids.boris,
          actorId: w.ids.vera,
          type: 'issue_commented',
          commentId,
        }),
      ]);
    });

    it('gives a mentioned assignee one notification about the mention', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });

      await comment(w, [mention(w.ids.vera)]);

      expect(await w.received()).toEqual([{ to: w.ids.vera, type: 'comment_mention' }]);
    });

    it('notifies nobody about an own comment with an own mention', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.vera });

      await comment(w, [mention(w.ids.vera)], w.vera.cookie);

      expect(await w.rows()).toEqual([]);
    });

    const edit = (w: Awaited<ReturnType<typeof world>>, commentId: string, ...inline: object[]) =>
      kit
        .send('patch', `${w.projectUrl}/issues/TKT-1/comments/${commentId}`, w.anna.cookie)
        .send(body(...inline))
        .expect(200);

    it('notifies only the member whom an edit mentions for the first time', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.boris });
      const commentId = await comment(w, [mention(w.ids.vera)]);
      const before = await w.received();

      await edit(w, commentId, mention(w.ids.vera), mention(w.ids.dina));

      expect(await w.received()).toEqual([...before, { to: w.ids.dina, type: 'comment_mention' }]);
    });

    it('notifies nobody about an edit that keeps the mention', async () => {
      const w = await world();
      await w.given({ assigneeId: w.ids.boris });
      const commentId = await comment(w, [mention(w.ids.vera)]);
      const before = await w.received();

      await edit(w, commentId, { type: 'text', text: 'ещё раз' }, mention(w.ids.vera));

      expect(await w.received()).toEqual(before);
    });
  });
});
