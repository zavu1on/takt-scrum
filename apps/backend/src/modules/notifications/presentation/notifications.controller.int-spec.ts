import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, notificationsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { newId } from '../../../shared/domain/id.js';

describe('notifications routes (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with Anna, the Lead of `TKT`, the Member Vera and the issue `TKT-1`. */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const vera = await kit.signUp({ name: 'Вера' });
    const org = await kit.createOrganization(anna.cookie);
    const orgUrl = `/api/organizations/${org.id}`;
    const projectUrl = `${orgUrl}/projects/TKT`;
    await kit
      .send('post', `${orgUrl}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    await kit.addMember(org.id, vera.email, 'member');
    const veraMembershipId = await kit.membershipIdOf(org.id, vera.email);
    await kit
      .send('post', `${projectUrl}/members`, anna.cookie)
      .send({ membershipId: veraMembershipId, role: 'member' })
      .expect(201);
    await kit
      .send('post', `${projectUrl}/issues`, anna.cookie)
      .send({ type: 'task', title: 'Настроить CI' })
      .expect(201);
    const userId = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    const ids = { anna: await userId(anna.email), vera: await userId(vera.email) };
    const change = (body: object) =>
      kit.send('patch', `${projectUrl}/issues/TKT-1`, anna.cookie).send(body).expect(200);
    const comment = (...inline: object[]) =>
      kit
        .send('post', `${projectUrl}/issues/TKT-1/comments`, anna.cookie)
        .send({
          body: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Секретный текст ' }, ...inline],
              },
            ],
          },
        })
        .expect(201);
    const list = async (cookie = vera.cookie) => {
      const res = await kit.send('get', `${orgUrl}/notifications`, cookie).expect(200);
      return notificationsResponseSchema.parse(res.body);
    };
    /** Stores `count` unread assignment notifications of Vera. @returns their ids, oldest first */
    const seed = async (count: number) => {
      const issue = await kit.prisma.issue.findFirstOrThrow({ where: { organizationId: org.id } });
      const seededIds = Array.from({ length: count }, () => newId());
      await kit.prisma.notification.createMany({
        data: seededIds.map((id) => ({
          id,
          organizationId: org.id,
          projectId: issue.projectId,
          userId: ids.vera,
          actorId: ids.anna,
          type: 'issue_assigned',
          entityType: 'issue',
          entityId: issue.id,
          payload: {},
          createdAt: new Date(),
        })),
      });
      return seededIds;
    };
    return {
      org,
      orgUrl,
      projectUrl,
      anna,
      vera,
      veraMembershipId,
      ids,
      change,
      comment,
      list,
      seed,
    };
  };

  describe('GET /api/organizations/:orgId/notifications', () => {
    it('lists from the newest, with the author, the key and the title, without the text of the comment', async () => {
      const w = await world();
      await w.change({ assigneeId: w.ids.vera });
      await w.comment();

      const res = await kit.send('get', `${w.orgUrl}/notifications`, w.vera.cookie).expect(200);

      const actor = { userId: w.ids.anna, name: 'Анна', avatarUrl: null };
      const issue = { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' };
      expect(res.body).toEqual({
        notifications: [
          expect.objectContaining({ type: 'issue_commented', actor, issue, readAt: null }),
          expect.objectContaining({ type: 'issue_assigned', actor, issue, readAt: null }),
        ],
        unreadCount: 2,
      });
      expect(JSON.stringify(res.body)).not.toContain('Секретный текст');
    });

    it('gives both statuses of a status change', async () => {
      const w = await world();
      await w.change({ assigneeId: w.ids.vera, status: 'todo' });
      await w.change({ status: 'review' });

      const { notifications } = await w.list();

      expect(notifications[0]).toMatchObject({
        type: 'issue_status_changed',
        from: 'todo',
        to: 'review',
      });
    });

    it('shows the current title of a renamed issue', async () => {
      const w = await world();
      await w.change({ assigneeId: w.ids.vera });

      await w.change({ title: 'Настроить CI и CD' });

      const { notifications } = await w.list();
      expect(notifications.map((item) => ('issue' in item ? item.issue.title : item.type))).toEqual(
        ['Настроить CI и CD'],
      );
    });

    it('returns the 50 newest of 60 notifications and counts all 60 as unread', async () => {
      const w = await world();
      const seeded = await w.seed(60);

      const { notifications, unreadCount } = await w.list();

      expect(notifications.map((item) => item.id)).toEqual(seeded.slice(10).toReversed());
      expect(unreadCount).toBe(60);
    });

    it('gives a new member an empty list and no unread ones', async () => {
      const w = await world();

      expect(await w.list()).toEqual({ notifications: [], unreadCount: 0 });
    });

    it('keeps the notifications of a member who is removed from the project', async () => {
      const w = await world();
      await w.comment({ type: 'mention', attrs: { id: w.ids.vera, label: 'Вера' } });
      const members = await kit.prisma.projectMember.findFirstOrThrow({
        where: { membershipId: w.veraMembershipId },
      });

      await kit
        .send('delete', `${w.projectUrl}/members/${members.membershipId}`, w.anna.cookie)
        .expect(204);

      const { notifications, unreadCount } = await w.list();
      expect(notifications.map((item) => item.type)).toEqual(['comment_mention']);
      expect(unreadCount).toBe(1);
    });
  });

  describe('visibility of projects and authors', () => {
    it('leaves out and does not count the notifications of an archived project', async () => {
      const w = await world();
      await w.change({ assigneeId: w.ids.vera });
      const oldUrl = `${w.orgUrl}/projects/OLD`;
      await kit
        .send('post', `${w.orgUrl}/projects`, w.anna.cookie)
        .send({ name: 'OLD', key: 'OLD' })
        .expect(201);
      await kit
        .send('post', `${oldUrl}/members`, w.anna.cookie)
        .send({ membershipId: w.veraMembershipId, role: 'member' })
        .expect(201);
      await kit
        .send('post', `${oldUrl}/issues`, w.anna.cookie)
        .send({ type: 'task', title: 'Старая задача' })
        .expect(201);
      await kit
        .send('patch', `${oldUrl}/issues/OLD-1`, w.anna.cookie)
        .send({ assigneeId: w.ids.vera })
        .expect(200);
      expect((await w.list()).unreadCount).toBe(2);
      // There is no route that archives a project.
      await kit.prisma.project.updateMany({
        where: { organizationId: w.org.id, key: 'OLD' },
        data: { archivedAt: new Date() },
      });

      const { notifications, unreadCount } = await w.list();

      expect(notifications.map((item) => ('issue' in item ? item.issue.key : item.type))).toEqual([
        'TKT-1',
      ]);
      expect(unreadCount).toBe(1);
    });

    it('keeps the notification of an author who deleted the account, without the author', async () => {
      const w = await world();
      const boris = await kit.signUp({ name: 'Борис' });
      await kit.addMember(w.org.id, boris.email, 'member');
      await kit
        .send('post', `${w.projectUrl}/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, boris.email), role: 'member' })
        .expect(201);
      await kit
        .send('patch', `${w.projectUrl}/issues/TKT-1`, boris.cookie)
        .send({ assigneeId: w.ids.vera })
        .expect(200);

      await kit.send('delete', '/api/me', boris.cookie).send({ password: PASSWORD }).expect(204);

      const { notifications } = await w.list();
      expect(notifications).toEqual([
        expect.objectContaining({ type: 'issue_assigned', actor: null }),
      ]);
    });
  });

  describe('notifications about deleted content', () => {
    it('removes all notifications of a deleted issue and keeps those of another issue', async () => {
      const w = await world();
      await w.change({ assigneeId: w.ids.vera });
      await w.comment();
      await kit
        .send('post', `${w.projectUrl}/issues`, w.anna.cookie)
        .send({ type: 'task', title: 'Описать API' })
        .expect(201);
      await kit
        .send('patch', `${w.projectUrl}/issues/TKT-2`, w.anna.cookie)
        .send({ assigneeId: w.ids.vera })
        .expect(200);

      await kit.send('delete', `${w.projectUrl}/issues/TKT-1`, w.anna.cookie).expect(204);

      const { notifications, unreadCount } = await w.list();
      expect(
        notifications.map((item) => [item.type, 'issue' in item ? item.issue.key : null]),
      ).toEqual([['issue_assigned', 'TKT-2']]);
      expect(unreadCount).toBe(1);
    });

    it('removes the notifications of a deleted comment from both recipients', async () => {
      const w = await world();
      const dina = await kit.signUp({ name: 'Дина' });
      await kit.addMember(w.org.id, dina.email, 'member');
      await kit
        .send('post', `${w.projectUrl}/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(w.org.id, dina.email), role: 'member' })
        .expect(201);
      const dinaId = (await kit.prisma.user.findFirstOrThrow({ where: { email: dina.email } })).id;
      await w.change({ assigneeId: w.ids.vera });
      const comment = await w.comment(
        { type: 'mention', attrs: { id: w.ids.vera, label: 'Вера' } },
        { type: 'mention', attrs: { id: dinaId, label: 'Дина' } },
      );
      expect((await w.list(dina.cookie)).unreadCount).toBe(1);
      expect((await w.list()).unreadCount).toBe(2);
      const { id } = comment.body as { id: string };

      await kit
        .send('delete', `${w.projectUrl}/issues/TKT-1/comments/${id}`, w.anna.cookie)
        .expect(204);

      expect(await w.list(dina.cookie)).toEqual({ notifications: [], unreadCount: 0 });
      const { notifications, unreadCount } = await w.list();
      expect(notifications.map((item) => item.type)).toEqual(['issue_assigned']);
      expect(unreadCount).toBe(1);
    });
  });

  describe('notifications of a departed member', () => {
    type World = Awaited<ReturnType<typeof world>>;
    const departures = [
      [
        'is removed',
        (w: World) =>
          kit.send('delete', `${w.orgUrl}/members/${w.veraMembershipId}`, w.anna.cookie),
      ],
      ['leaves', (w: World) => kit.send('post', `${w.orgUrl}/leave`, w.vera.cookie)],
    ] as const;

    /** "Beta" of Anna, where Vera has one notification. @returns the address of "Beta" */
    const betaWithANotification = async (w: World) => {
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      const betaUrl = `/api/organizations/${beta.id}`;
      await kit.addMember(beta.id, w.vera.email, 'member');
      await kit
        .send('post', `${betaUrl}/projects`, w.anna.cookie)
        .send({ name: 'BET', key: 'BET' })
        .expect(201);
      await kit
        .send('post', `${betaUrl}/projects/BET/members`, w.anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(beta.id, w.vera.email), role: 'member' })
        .expect(201);
      await kit
        .send('post', `${betaUrl}/projects/BET/issues`, w.anna.cookie)
        .send({ type: 'task', title: 'Описать API' })
        .expect(201);
      await kit
        .send('patch', `${betaUrl}/projects/BET/issues/BET-1`, w.anna.cookie)
        .send({ assigneeId: w.ids.vera })
        .expect(200);
      return betaUrl;
    };

    const inviteAndAccept = async (w: World) => {
      await kit.verifyEmail(w.anna.email);
      await kit.verifyEmail(w.vera.email);
      const res = await kit
        .send('post', `${w.orgUrl}/invitations`, w.anna.cookie)
        .send({ emails: [w.vera.email], role: 'member' })
        .expect(201);
      const [invitation] = res.body as { id: string }[];
      await kit
        .send('post', `/api/me/invitations/${invitation!.id}/accept`, w.vera.cookie)
        .expect(200);
    };

    it.each(departures)(
      'has an empty list after the member %s and joins again, and keeps the other organization',
      async (_, depart) => {
        const w = await world();
        await w.change({ assigneeId: w.ids.vera });
        const betaUrl = await betaWithANotification(w);

        await depart(w).expect(204);
        await inviteAndAccept(w);

        expect(await w.list()).toEqual({ notifications: [], unreadCount: 0 });
        const res = await kit.send('get', `${betaUrl}/notifications`, w.vera.cookie).expect(200);
        const beta = notificationsResponseSchema.parse(res.body);
        expect(
          beta.notifications.map((item) => ('issue' in item ? item.issue.key : item.type)),
        ).toEqual(['BET-1']);
        expect(beta.unreadCount).toBe(1);
      },
    );
  });

  describe('PUT /api/organizations/:orgId/notifications/:notificationId/read', () => {
    const markRead = (orgUrl: string, id: string, cookie: string[]) =>
      kit.send('put', `${orgUrl}/notifications/${id}/read`, cookie);
    const readAtOf = async (id: string) =>
      (await kit.prisma.notification.findUniqueOrThrow({ where: { id } })).readAt;

    it('answers 204 twice, keeps the first time and counts one unread less', async () => {
      const w = await world();
      const [first] = await w.seed(2);

      await markRead(w.orgUrl, first!, w.vera.cookie).expect(204);
      const readAt = await readAtOf(first!);
      await markRead(w.orgUrl, first!, w.vera.cookie).expect(204);

      expect(readAt).not.toBeNull();
      expect(await readAtOf(first!)).toEqual(readAt);
      const { notifications, unreadCount } = await w.list();
      expect(notifications.map((item) => [item.id, item.readAt !== null])).toEqual([
        [expect.any(String), false],
        [first, true],
      ]);
      expect(unreadCount).toBe(1);
    });

    /** Marks the notification and expects the 404. @returns the error code */
    const refusalCode = async (orgUrl: string, id: string, cookie: string[]) => {
      const res = await markRead(orgUrl, id, cookie).expect(404);
      return apiErrorSchema.parse(res.body).code;
    };

    it('answers 404 NOTIFICATION_NOT_FOUND for the notification of another user and keeps it unread', async () => {
      const w = await world();
      const [id] = await w.seed(1);

      expect(await refusalCode(w.orgUrl, id!, w.anna.cookie)).toBe('NOTIFICATION_NOT_FOUND');

      expect(await readAtOf(id!)).toBeNull();
    });

    it('answers 404 NOTIFICATION_NOT_FOUND for a notification of another organization', async () => {
      const w = await world();
      const [id] = await w.seed(1);
      const beta = await kit.createOrganization(w.vera.cookie, 'Beta');

      expect(await refusalCode(`/api/organizations/${beta.id}`, id!, w.vera.cookie)).toBe(
        'NOTIFICATION_NOT_FOUND',
      );

      expect(await readAtOf(id!)).toBeNull();
    });

    it.each([newId(), 'not-a-uuid'])('answers 404 NOTIFICATION_NOT_FOUND for %s', async (id) => {
      const w = await world();

      expect(await refusalCode(w.orgUrl, id, w.vera.cookie)).toBe('NOTIFICATION_NOT_FOUND');
    });
  });

  describe('POST /api/organizations/:orgId/notifications/read-all', () => {
    const readAll = (orgUrl: string, through: string, cookie: string[]) =>
      kit.send('post', `${orgUrl}/notifications/read-all`, cookie).send({ through }).expect(204);
    const unreadIds = async (userId: string) => {
      const rows = await kit.prisma.notification.findMany({
        where: { userId, readAt: null },
        orderBy: { id: 'asc' },
      });
      return rows.map((row) => row.id);
    };

    it('marks all up to the newest one, also those outside the list, only in this organization', async () => {
      const w = await world();
      // "Beta" also has Vera, and one notification of her.
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit.addMember(beta.id, w.vera.email, 'member');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'BET', key: 'BET' })
        .expect(201);
      const betaProject = await kit.prisma.project.findFirstOrThrow({
        where: { organizationId: beta.id },
      });
      const betaId = newId();
      await kit.prisma.notification.create({
        data: {
          id: betaId,
          organizationId: beta.id,
          projectId: betaProject.id,
          userId: w.ids.vera,
          actorId: w.ids.anna,
          type: 'issue_assigned',
          entityType: 'issue',
          entityId: newId(),
          payload: {},
          createdAt: new Date(),
        },
      });
      const seeded = await w.seed(60);

      await readAll(w.orgUrl, seeded.at(-1)!, w.vera.cookie);

      expect((await w.list()).unreadCount).toBe(0);
      // The newest id of all is in "Acme", so only the organization keeps this one unread.
      expect(await unreadIds(w.ids.vera)).toEqual([betaId]);
    });

    it('keeps a notification that is newer than the boundary unread', async () => {
      const w = await world();
      const [, second] = await w.seed(2);
      const [third] = await w.seed(1);

      await readAll(w.orgUrl, second!, w.vera.cookie);

      expect(await unreadIds(w.ids.vera)).toEqual([third]);
    });

    it('keeps the time of a notification that was read before', async () => {
      const w = await world();
      const [first, second] = await w.seed(2);
      const readAt = new Date('2027-01-04T10:00:00Z');
      await kit.prisma.notification.update({ where: { id: first! }, data: { readAt } });

      await readAll(w.orgUrl, second!, w.vera.cookie);

      const row = await kit.prisma.notification.findUniqueOrThrow({ where: { id: first! } });
      expect(row.readAt).toEqual(readAt);
    });

    it('does not mark the notifications of another user', async () => {
      const w = await world();
      const [id] = await w.seed(1);

      await readAll(w.orgUrl, id!, w.anna.cookie);

      expect(await unreadIds(w.ids.vera)).toEqual([id]);
    });

    it('does not mark the notifications of an archived project', async () => {
      const w = await world();
      const [id] = await w.seed(1);
      await kit.prisma.project.updateMany({
        where: { organizationId: w.org.id },
        data: { archivedAt: new Date() },
      });

      await readAll(w.orgUrl, id!, w.vera.cookie);

      expect(await unreadIds(w.ids.vera)).toEqual([id]);
    });

    it('works when the notification of the boundary is already deleted', async () => {
      const w = await world();
      const [, second] = await w.seed(2);
      await kit.prisma.notification.delete({ where: { id: second! } });

      await readAll(w.orgUrl, second!, w.vera.cookie);

      expect(await unreadIds(w.ids.vera)).toEqual([]);
    });
  });
});
