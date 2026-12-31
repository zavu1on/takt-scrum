import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  activeSprintsResponseSchema,
  apiErrorSchema,
  myIssuesResponseSchema,
  notificationsResponseSchema,
  todayCheckInsResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

/** Every route with `:orgId`. Add new routes here: the guard must hide each of them. */
const ROUTES: {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  adminOnly: boolean;
}[] = [
  { method: 'get', path: '/api/organizations/:orgId', adminOnly: false },
  { method: 'patch', path: '/api/organizations/:orgId', adminOnly: true },
  { method: 'put', path: '/api/organizations/:orgId/visit', adminOnly: false },
  { method: 'put', path: '/api/organizations/:orgId/logo', adminOnly: true },
  { method: 'delete', path: '/api/organizations/:orgId/logo', adminOnly: true },
  { method: 'post', path: '/api/organizations/:orgId/leave', adminOnly: false },
  { method: 'post', path: '/api/organizations/:orgId/ownership-transfer', adminOnly: true },
  { method: 'get', path: '/api/organizations/:orgId/members', adminOnly: false },
  { method: 'get', path: '/api/organizations/:orgId/active-sprints', adminOnly: false },
  { method: 'get', path: '/api/organizations/:orgId/my-issues', adminOnly: false },
  { method: 'patch', path: '/api/organizations/:orgId/members/:membershipId', adminOnly: true },
  { method: 'delete', path: '/api/organizations/:orgId/members/:membershipId', adminOnly: true },
  { method: 'get', path: '/api/organizations/:orgId/invitations', adminOnly: true },
  { method: 'post', path: '/api/organizations/:orgId/invitations', adminOnly: true },
  {
    method: 'post',
    path: '/api/organizations/:orgId/invitations/:invitationId/resend',
    adminOnly: true,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/invitations/:invitationId/revoke',
    adminOnly: true,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/invitations/:invitationId/link',
    adminOnly: true,
  },
  { method: 'get', path: '/api/organizations/:orgId/projects', adminOnly: false },
  { method: 'post', path: '/api/organizations/:orgId/projects', adminOnly: false },
  { method: 'post', path: '/api/organizations/:orgId/projects/example', adminOnly: false },
  { method: 'get', path: '/api/organizations/:orgId/projects/key-availability', adminOnly: false },
  { method: 'get', path: '/api/organizations/:orgId/projects/:projectKey', adminOnly: false },
  { method: 'get', path: '/api/organizations/:orgId/issues/search', adminOnly: false },
  {
    method: 'put',
    path: '/api/organizations/:orgId/projects/:projectKey/favorite',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/favorite',
    adminOnly: false,
  },
  { method: 'put', path: '/api/organizations/:orgId/projects/:projectKey/visit', adminOnly: false },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/members',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/members',
    adminOnly: false,
  },
  {
    method: 'patch',
    path: '/api/organizations/:orgId/projects/:projectKey/members/:membershipId',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/members/:membershipId',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/issues',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/backlog',
    adminOnly: false,
  },
  {
    method: 'put',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueId/backlog-position',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef',
    adminOnly: false,
  },
  {
    method: 'patch',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef',
    adminOnly: false,
  },
  {
    method: 'put',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/blocker',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/blocker',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/comments',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/comments',
    adminOnly: false,
  },
  {
    method: 'patch',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/comments/:commentId',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/comments/:commentId',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/history',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/labels',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/labels',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/defaults',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/started',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/velocity',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/start',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/complete',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/check-ins',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/check-ins',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/check-ins/mine',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/check-ins/draft',
    adminOnly: false,
  },
  { method: 'get', path: '/api/organizations/:orgId/check-ins/today', adminOnly: false },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintId/pulse',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/burndown',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro/replay',
    adminOnly: false,
  },
  {
    method: 'post',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro/cards',
    adminOnly: false,
  },
  {
    method: 'patch',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro/cards/:cardId',
    adminOnly: false,
  },
  {
    method: 'delete',
    path: '/api/organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro/cards/:cardId',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/board',
    adminOnly: false,
  },
  {
    method: 'get',
    path: '/api/organizations/:orgId/projects/:projectKey/updates',
    adminOnly: false,
  },
  {
    method: 'put',
    path: '/api/organizations/:orgId/projects/:projectKey/issues/:issueRef/board-status',
    adminOnly: false,
  },
  { method: 'get', path: '/api/organizations/:orgId/notifications', adminOnly: false },
  {
    method: 'put',
    path: '/api/organizations/:orgId/notifications/:notificationId/read',
    adminOnly: false,
  },
  { method: 'post', path: '/api/organizations/:orgId/notifications/read-all', adminOnly: false },
];
const withId = (path: string, orgId: string) =>
  path
    .replace(':orgId', orgId)
    .replace(':membershipId', randomUUID())
    .replace(':invitationId', randomUUID())
    .replace(':issueId', randomUUID())
    .replace(':issueRef', randomUUID())
    .replace(':commentId', randomUUID())
    .replace(':cardId', randomUUID())
    .replace(':notificationId', randomUUID())
    .replace(':sprintId', randomUUID())
    .replace(':sprintNumber', '1')
    .replace(':projectKey', 'TKT');

describe('tenant isolation (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const hidden = async (
    { method, path }: (typeof ROUTES)[number],
    cookie: string[],
    orgId: string,
  ) => {
    const res = await kit.send(method, withId(path, orgId), cookie).send({ name: 'Acme Inc' });
    return { status: res.status, code: apiErrorSchema.parse(res.body).code };
  };
  /** Every stored row of the organization, to prove that a refused request wrote nothing. */
  const snapshot = async (organizationId: string) => ({
    organization: await kit.prisma.organization.findUnique({ where: { id: organizationId } }),
    memberships: await kit.prisma.membership.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    projects: await kit.prisma.project.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    projectMembers: await kit.prisma.projectMember.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    issues: await kit.prisma.issue.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    comments: await kit.prisma.comment.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    activityEvents: await kit.prisma.activityEvent.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    labels: await kit.prisma.label.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    issueLabels: await kit.prisma.issueLabel.findMany({
      where: { organizationId },
      orderBy: [{ issueId: 'asc' }, { labelId: 'asc' }],
    }),
    sprints: await kit.prisma.sprint.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    checkIns: await kit.prisma.checkIn.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    retros: await kit.prisma.retro.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    retroCards: await kit.prisma.retroCard.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    projectUserStates: await kit.prisma.projectUserState.findMany({
      where: { organizationId },
      orderBy: { projectId: 'asc' },
    }),
    invitations: await kit.prisma.invitation.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    notifications: await kit.prisma.notification.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
  });
  const NOT_FOUND = { status: 404, code: 'ORGANIZATION_NOT_FOUND' };

  describe.each(ROUTES)('$method $path', (route) => {
    it('hides an organization of someone else and changes nothing in the database', async () => {
      const owner = await kit.signUp();
      await kit.verifyEmail(owner.email);
      const org = await kit.createOrganization(owner.cookie);
      await kit
        .send('post', `/api/organizations/${org.id}/invitations`, owner.cookie)
        .send({ emails: [uniqueEmail('vera')], role: 'member' })
        .expect(201);
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, owner.cookie)
        .send({ name: 'Takt', key: 'TKT' })
        .expect(201);
      // Two issues, so that a move would change a stored rank.
      for (const title of ['Первая', 'Вторая']) {
        await kit
          .send('post', `/api/organizations/${org.id}/projects/TKT/issues`, owner.cookie)
          .send({ type: 'task', title })
          .expect(201);
      }
      const before = await snapshot(org.id);

      expect(await hidden(route, (await kit.signUp()).cookie, org.id)).toEqual(NOT_FOUND);

      expect(await snapshot(org.id)).toEqual(before);
    });

    it('hides an organization that does not exist and an id that is not a UUID', async () => {
      const { cookie } = await kit.signUp();

      expect(await hidden(route, cookie, randomUUID())).toEqual(NOT_FOUND);
      expect(await hidden(route, cookie, 'acme')).toEqual(NOT_FOUND);
    });

    it('hides an organization from a removed member', async () => {
      const org = await kit.createOrganization((await kit.signUp()).cookie);
      const boris = await kit.signUp();
      await kit.addMember(org.id, boris.email, 'admin');
      await kit.prisma.membership.updateMany({
        where: { organizationId: org.id, role: 'admin' },
        data: { status: 'removed', removedAt: new Date() },
      });

      expect(await hidden(route, boris.cookie, org.id)).toEqual(NOT_FOUND);
    });

    it('hides a deleted organization', async () => {
      const owner = await kit.signUp();
      const org = await kit.createOrganization(owner.cookie);
      await kit.prisma.organization.update({
        where: { id: org.id },
        data: { deletedAt: new Date() },
      });

      expect(await hidden(route, owner.cookie, org.id)).toEqual(NOT_FOUND);
    });
  });

  describe.each(ROUTES.filter((route) => route.adminOnly))('$method $path', (route) => {
    it('refuses a Member with FORBIDDEN_ROLE', async () => {
      const org = await kit.createOrganization((await kit.signUp()).cookie);
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');

      expect(await hidden(route, vera.cookie, org.id)).toEqual({
        status: 403,
        code: 'FORBIDDEN_ROLE',
      });
    });
  });

  describe('resources of another organization in the address', () => {
    /** Anna owns "Acme" and "Beta". Gleb is a member of "Beta" only, and "Beta" has an invitation. */
    const twoOrganizations = async () => {
      const anna = await kit.signUp();
      await kit.verifyEmail(anna.email);
      const acme = await kit.createOrganization(anna.cookie, 'Acme');
      const beta = await kit.createOrganization(anna.cookie, 'Beta');
      const gleb = await kit.signUp();
      await kit.addMember(beta.id, gleb.email, 'member');
      const res = await kit
        .send('post', `/api/organizations/${beta.id}/invitations`, anna.cookie)
        .send({ emails: [uniqueEmail('vera')], role: 'member' })
        .expect(201);
      const invitationId = (res.body as { id: string }[])[0]!.id;
      return {
        anna,
        acme,
        beta,
        invitationId,
        glebMembershipId: await kit.membershipIdOf(beta.id, gleb.email),
      };
    };

    /**
     * Anna owns "Acme" with `TKT` and "Beta" with `BET`, the issue `BET-1` and a label.
     * Gleb is a member of "Acme" only, so "Beta" is closed to him. Anna is the Owner of both.
     */
    const issueWorld = async () => {
      const anna = await kit.signUp();
      const acme = await kit.createOrganization(anna.cookie, 'Acme');
      const beta = await kit.createOrganization(anna.cookie, 'Beta');
      const gleb = await kit.signUp();
      await kit.addMember(acme.id, gleb.email, 'member');
      for (const [org, key] of [
        [acme, 'TKT'],
        [beta, 'BET'],
      ] as const) {
        await kit
          .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
          .send({ name: key, key })
          .expect(201);
      }
      const created = await kit
        .send('post', `/api/organizations/${beta.id}/projects/BET/issues`, anna.cookie)
        .send({ type: 'task', title: 'Чужая' })
        .expect(201);
      await kit
        .send('post', `/api/organizations/${beta.id}/projects/BET/labels`, anna.cookie)
        .send({ name: 'secret' })
        .expect(201);
      return { anna, gleb, acme, beta, betaIssueId: (created.body as { id: string }).id };
    };

    it('answers 404 ORGANIZATION_NOT_FOUND to reading and changing BET-1 by UUID without membership in "Beta"', async () => {
      const { gleb, beta, betaIssueId } = await issueWorld();
      const before = await snapshot(beta.id);
      const base = `/api/organizations/${beta.id}/projects/BET`;

      for (const res of [
        await kit.send('get', `${base}/issues/${betaIssueId}`, gleb.cookie),
        await kit
          .send('patch', `${base}/issues/${betaIssueId}`, gleb.cookie)
          .send({ title: 'Взлом' }),
        await kit.send('get', `${base}/labels`, gleb.cookie),
        await kit.send('post', `${base}/labels`, gleb.cookie).send({ name: 'hack' }),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to moving BET-1 into a sprint of "Beta" without membership in "Beta"', async () => {
      const { anna, gleb, beta, betaIssueId } = await issueWorld();
      const sprint = await kit
        .send('post', `/api/organizations/${beta.id}/projects/BET/sprints`, anna.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      const before = await snapshot(beta.id);

      const res = await kit
        .send(
          'put',
          `/api/organizations/${beta.id}/projects/BET/issues/${betaIssueId}/backlog-position`,
          gleb.cookie,
        )
        .send({ sprintId: (sprint.body as { id: string }).id, afterIssueId: null });

      expect(res.status).toBe(404);
      expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      expect(await snapshot(beta.id)).toEqual(before);
    });

    /** Puts `BET-1` into the active sprint of "Beta" with the status todo. */
    const startBetaSprint = async (
      anna: { cookie: string[] },
      beta: { id: string },
      betaIssueId: string,
    ) => {
      const base = `/api/organizations/${beta.id}/projects/BET`;
      const sprint = await kit
        .send('post', `${base}/sprints`, anna.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      const sprintId = (sprint.body as { id: string }).id;
      await kit.prisma.issue.update({
        where: { id: betaIssueId },
        data: { sprintId, status: 'todo' },
      });
      await kit
        .send('post', `${base}/sprints/${sprintId}/start`, anna.cookie)
        .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);
    };

    it('gives a member of both organizations only the active sprint of the organization in the address', async () => {
      const { anna, acme, beta } = await issueWorld();
      for (const [org, key] of [
        [acme, 'TKT'],
        [beta, 'BET'],
      ] as const) {
        const base = `/api/organizations/${org.id}/projects/${key}`;
        const issue = await kit
          .send('post', `${base}/issues`, anna.cookie)
          .send({ type: 'task', title: 'Задача спринта' })
          .expect(201);
        const sprint = await kit
          .send('post', `${base}/sprints`, anna.cookie)
          .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201);
        const sprintId = (sprint.body as { id: string }).id;
        await kit
          .send(
            'put',
            `${base}/issues/${(issue.body as { id: string }).id}/backlog-position`,
            anna.cookie,
          )
          .send({ sprintId, afterIssueId: null })
          .expect(204);
        await kit
          .send('post', `${base}/sprints/${sprintId}/start`, anna.cookie)
          .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(200);
      }

      const res = await kit
        .send('get', `/api/organizations/${acme.id}/active-sprints`, anna.cookie)
        .expect(200);

      const { sprints } = activeSprintsResponseSchema.parse(res.body);
      expect(sprints.map((item) => item.project.key)).toEqual(['TKT']);
    });

    it('gives a member of both organizations only the check-in state of the organization in the address', async () => {
      const { anna, acme, beta } = await issueWorld();
      const sprintIds: string[] = [];
      for (const [org, key] of [
        [acme, 'TKT'],
        [beta, 'BET'],
      ] as const) {
        const sprint = await kit
          .send('post', `/api/organizations/${org.id}/projects/${key}/sprints`, anna.cookie)
          .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201);
        const sprintId = (sprint.body as { id: string }).id;
        await kit.prisma.sprint.update({ where: { id: sprintId }, data: { status: 'active' } });
        sprintIds.push(sprintId);
      }
      // Every day is a working day, so the test does not depend on the day it runs.
      for (const org of [acme, beta]) {
        await kit
          .send('patch', `/api/organizations/${org.id}`, anna.cookie)
          .send({ workingDays: [1, 2, 3, 4, 5, 6, 7] })
          .expect(200);
      }

      const res = await kit
        .send('get', `/api/organizations/${acme.id}/check-ins/today`, anna.cookie)
        .expect(200);

      const { sprints } = todayCheckInsResponseSchema.parse(res.body);
      expect(sprints).toEqual([{ sprintId: sprintIds[0], state: 'available' }]);
    });

    it('refuses BET-1 in a check-in of "Acme" from a member of both and keeps it', async () => {
      const { anna, acme, betaIssueId } = await issueWorld();
      const base = `/api/organizations/${acme.id}/projects/TKT/sprints`;
      const sprint = await kit
        .send('post', base, anna.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      const sprintId = (sprint.body as { id: string }).id;
      await kit.prisma.sprint.update({ where: { id: sprintId }, data: { status: 'active' } });
      // Every day is a working day, so the test does not depend on the day it runs.
      await kit
        .send('patch', `/api/organizations/${acme.id}`, anna.cookie)
        .send({ workingDays: [1, 2, 3, 4, 5, 6, 7] })
        .expect(200);

      const res = await kit
        .send('post', `${base}/${sprintId}/check-ins`, anna.cookie)
        .send({
          doneText: 'Сделал',
          planText: 'Сделаю',
          blockersText: 'Жду доступ',
          confidence: 4,
          linkedIssueIds: [betaIssueId],
        })
        .expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('CHECK_IN_ISSUES_UNAVAILABLE');
      const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: betaIssueId } });
      expect(issue.isBlocked).toBe(false);
      expect(await kit.prisma.checkIn.count({ where: { sprintId } })).toBe(0);
    });

    it('gives a member of both organizations only the own issues of the organization in the address', async () => {
      const { anna, acme, beta, betaIssueId } = await issueWorld();
      const created = await kit
        .send('post', `/api/organizations/${acme.id}/projects/TKT/issues`, anna.cookie)
        .send({ type: 'task', title: 'Своя' })
        .expect(201);
      const annaUser = await kit.prisma.user.findFirstOrThrow({ where: { email: anna.email } });
      for (const [org, key, issueId] of [
        [acme, 'TKT', (created.body as { id: string }).id],
        [beta, 'BET', betaIssueId],
      ] as const) {
        const base = `/api/organizations/${org.id}/projects/${key}`;
        await kit
          .send('patch', `${base}/issues/${key}-1`, anna.cookie)
          .send({ assigneeId: annaUser.id })
          .expect(200);
        const sprint = await kit
          .send('post', `${base}/sprints`, anna.cookie)
          .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201);
        const sprintId = (sprint.body as { id: string }).id;
        await kit
          .send('put', `${base}/issues/${issueId}/backlog-position`, anna.cookie)
          .send({ sprintId, afterIssueId: null })
          .expect(204);
        await kit
          .send('post', `${base}/sprints/${sprintId}/start`, anna.cookie)
          .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(200);
      }

      const res = await kit
        .send('get', `/api/organizations/${acme.id}/my-issues`, anna.cookie)
        .expect(200);

      const { issues } = myIssuesResponseSchema.parse(res.body);
      expect(issues.map((issue) => issue.key)).toEqual(['TKT-1']);
    });

    it('gives a member of both organizations only the notifications of the organization in the address', async () => {
      const { anna, gleb, acme, beta } = await issueWorld();
      // Gleb joins "Beta" too and gets one notification in each organization.
      await kit.addMember(beta.id, gleb.email, 'member');
      const glebUser = await kit.prisma.user.findFirstOrThrow({ where: { email: gleb.email } });
      await kit
        .send('post', `/api/organizations/${acme.id}/projects/TKT/issues`, anna.cookie)
        .send({ type: 'task', title: 'Своя' })
        .expect(201);
      for (const [org, key] of [
        [acme, 'TKT'],
        [beta, 'BET'],
      ] as const) {
        const base = `/api/organizations/${org.id}/projects/${key}`;
        await kit
          .send('post', `${base}/members`, anna.cookie)
          .send({ membershipId: await kit.membershipIdOf(org.id, gleb.email), role: 'member' })
          .expect(201);
        await kit
          .send('patch', `${base}/issues/${key}-1`, anna.cookie)
          .send({ assigneeId: glebUser.id })
          .expect(200);
      }

      const res = await kit
        .send('get', `/api/organizations/${acme.id}/notifications`, gleb.cookie)
        .expect(200);

      const { notifications, unreadCount } = notificationsResponseSchema.parse(res.body);
      expect(notifications.map((item) => ('issue' in item ? item.issue.key : item.type))).toEqual([
        'TKT-1',
      ]);
      expect(unreadCount).toBe(1);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to reading the board and moving BET-1 without membership in "Beta" and keeps it', async () => {
      const { anna, gleb, beta, betaIssueId } = await issueWorld();
      await startBetaSprint(anna, beta, betaIssueId);
      const before = await snapshot(beta.id);
      const base = `/api/organizations/${beta.id}/projects/BET`;

      for (const res of [
        await kit.send('get', `${base}/board`, gleb.cookie),
        await kit
          .send('put', `${base}/issues/BET-1/board-status`, gleb.cookie)
          .send({ status: 'done' }),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ISSUE_NOT_FOUND to moving the UUID of BET-1 at the address of TKT in "Acme" and keeps it', async () => {
      const { anna, acme, beta, betaIssueId } = await issueWorld();
      await startBetaSprint(anna, beta, betaIssueId);
      const before = await snapshot(beta.id);

      const res = await kit
        .send(
          'put',
          `/api/organizations/${acme.id}/projects/TKT/issues/${betaIssueId}/board-status`,
          anna.cookie,
        )
        .send({ status: 'done' });

      expect(res.status).toBe(404);
      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to reading and adding comments of BET-1 without membership in "Beta"', async () => {
      const { gleb, beta, betaIssueId } = await issueWorld();
      const before = await snapshot(beta.id);
      const url = `/api/organizations/${beta.id}/projects/BET/issues/${betaIssueId}/comments`;
      const body = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }],
      };

      for (const res of [
        await kit.send('get', url, gleb.cookie),
        await kit.send('post', url, gleb.cookie).send({ body }),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to searching "Beta" without membership in it', async () => {
      const { gleb, beta } = await issueWorld();

      const res = await kit
        .send('get', `/api/organizations/${beta.id}/issues/search`, gleb.cookie)
        .query({ q: 'Чужая' });

      expect(res.status).toBe(404);
      expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('does not find the issue of "Beta" when searching the address of "Acme" as a member of both', async () => {
      const { anna, acme } = await issueWorld();

      const res = await kit
        .send('get', `/api/organizations/${acme.id}/issues/search`, anna.cookie)
        .query({ q: 'Чужая' })
        .expect(200);

      expect(res.body).toEqual([]);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to the history of BET-1 without membership in "Beta"', async () => {
      const { gleb, beta, betaIssueId } = await issueWorld();
      const before = await snapshot(beta.id);

      for (const ref of [betaIssueId, 'BET-1']) {
        const res = await kit.send(
          'get',
          `/api/organizations/${beta.id}/projects/BET/issues/${ref}/history`,
          gleb.cookie,
        );
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ISSUE_NOT_FOUND to the history of the UUID of BET-1 at the address of TKT in "Acme"', async () => {
      const { anna, acme, betaIssueId } = await issueWorld();

      const res = await kit.send(
        'get',
        `/api/organizations/${acme.id}/projects/TKT/issues/${betaIssueId}/history`,
        anna.cookie,
      );

      expect(res.status).toBe(404);
      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('answers 404 COMMENT_NOT_FOUND to changing and deleting a comment of "Beta" at the address of TKT in "Acme"', async () => {
      const { anna, gleb, acme, beta, betaIssueId } = await issueWorld();
      const body = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Secret' }] }],
      };
      const created = await kit
        .send(
          'post',
          `/api/organizations/${beta.id}/projects/BET/issues/${betaIssueId}/comments`,
          anna.cookie,
        )
        .send({ body })
        .expect(201);
      const commentId = (created.body as { id: string }).id;
      await kit
        .send('post', `/api/organizations/${acme.id}/projects/TKT/issues`, anna.cookie)
        .send({ type: 'task', title: 'Своя' })
        .expect(201);
      const before = await snapshot(beta.id);
      const url = `/api/organizations/${acme.id}/projects/TKT/issues/TKT-1/comments/${commentId}`;

      for (const res of [
        await kit.send('patch', url, gleb.cookie).send({
          body: {
            ...body,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hacked' }] }],
          },
        }),
        await kit.send('delete', url, gleb.cookie),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ISSUE_NOT_FOUND to the UUID of BET-1 at the address of TKT in "Acme"', async () => {
      const { anna, acme, betaIssueId } = await issueWorld();
      const base = `/api/organizations/${acme.id}/projects/TKT/issues/${betaIssueId}`;

      const read = await kit.send('get', base, anna.cookie);
      const write = await kit.send('patch', base, anna.cookie).send({ title: 'Взлом' });

      for (const res of [read, write]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to blocking, unblocking and deleting BET-1 without membership in "Beta" and keeps it', async () => {
      const { gleb, beta, betaIssueId } = await issueWorld();
      const before = await snapshot(beta.id);
      const base = `/api/organizations/${beta.id}/projects/BET/issues/${betaIssueId}`;

      for (const res of [
        await kit
          .send('put', `${base}/blocker`, gleb.cookie)
          .send({ reason: 'Взлом', blockingIssueId: null }),
        await kit.send('delete', `${base}/blocker`, gleb.cookie),
        await kit.send('delete', base, gleb.cookie),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 ISSUE_NOT_FOUND to blocking, unblocking and deleting the UUID of BET-1 at the address of TKT in "Acme"', async () => {
      const { anna, acme, beta, betaIssueId } = await issueWorld();
      const before = await snapshot(beta.id);
      const base = `/api/organizations/${acme.id}/projects/TKT/issues/${betaIssueId}`;

      for (const res of [
        await kit
          .send('put', `${base}/blocker`, anna.cookie)
          .send({ reason: 'Взлом', blockingIssueId: null }),
        await kit.send('delete', `${base}/blocker`, anna.cookie),
        await kit.send('delete', base, anna.cookie),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
      }
      expect(await snapshot(beta.id)).toEqual(before);
    });

    it('answers 404 PROJECT_NOT_FOUND to the key BET-1 at the address of "Acme"', async () => {
      const { anna, acme } = await issueWorld();
      const base = `/api/organizations/${acme.id}/projects/BET/issues/BET-1`;

      const read = await kit.send('get', base, anna.cookie);
      const write = await kit.send('patch', base, anna.cookie).send({ title: 'Взлом' });

      for (const res of [read, write]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('PROJECT_NOT_FOUND');
      }
    });

    it('answers 404 to the labels of the project of the other organization', async () => {
      const { anna, acme } = await issueWorld();
      const base = `/api/organizations/${acme.id}/projects/BET/labels`;

      for (const res of [
        await kit.send('get', base, anna.cookie),
        await kit.send('post', base, anna.cookie).send({ name: 'hack' }),
      ]) {
        expect(res.status).toBe(404);
        expect(apiErrorSchema.parse(res.body).code).toBe('PROJECT_NOT_FOUND');
      }
    });

    it('answers 404 to the removal of a member of the other organization and keeps the member', async () => {
      const { anna, acme, beta, glebMembershipId } = await twoOrganizations();

      const res = await kit
        .send('delete', `/api/organizations/${acme.id}/members/${glebMembershipId}`, anna.cookie)
        .expect(404);

      expect(apiErrorSchema.parse(res.body).code).not.toBe('ORGANIZATION_NOT_FOUND');
      const stored = await kit.prisma.membership.findUniqueOrThrow({
        where: { id: glebMembershipId },
      });
      expect(stored).toMatchObject({ organizationId: beta.id, status: 'active' });
    });

    it('answers 404 to a role change of a member of the other organization', async () => {
      const { anna, acme, glebMembershipId } = await twoOrganizations();

      await kit
        .send('patch', `/api/organizations/${acme.id}/members/${glebMembershipId}`, anna.cookie)
        .send({ role: 'admin' })
        .expect(404);

      const stored = await kit.prisma.membership.findUniqueOrThrow({
        where: { id: glebMembershipId },
      });
      expect(stored.role).toBe('member');
    });

    it.each(['revoke', 'resend'] as const)(
      'answers 404 to %s of an invitation of the other organization and keeps it pending',
      async (action) => {
        const { anna, acme, invitationId } = await twoOrganizations();
        const before = await kit.prisma.invitation.findUniqueOrThrow({
          where: { id: invitationId },
        });

        await kit
          .send(
            'post',
            `/api/organizations/${acme.id}/invitations/${invitationId}/${action}`,
            anna.cookie,
          )
          .expect(404);

        expect(
          await kit.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } }),
        ).toEqual(before);
        expect(before.status).toBe('pending');
      },
    );

    it('answers 404 to the link of an invitation of the other organization', async () => {
      const { anna, acme, invitationId } = await twoOrganizations();

      const res = await kit.send(
        'get',
        `/api/organizations/${acme.id}/invitations/${invitationId}/link`,
        anna.cookie,
      );

      expect(res.status).toBe(404);
    });
  });
});
