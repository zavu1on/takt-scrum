import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, projectResponseSchema, projectsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { newId } from '../../../shared/domain/id.js';

describe('projects (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  const create = (cookie: string[], orgId: string, body: unknown) =>
    kit.send('post', `/api/organizations/${orgId}/projects`, cookie).send(body as object);
  const availability = (cookie: string[], orgId: string, key: string) =>
    kit.send('get', `/api/organizations/${orgId}/projects/key-availability`, cookie).query({ key });
  /** An organization with its Owner. */
  const anOrganization = async () => {
    const owner = await kit.signUp();
    const org = await kit.createOrganization(owner.cookie);
    return { owner, org };
  };
  const errorOf = (body: unknown) => apiErrorSchema.parse(body);

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/organizations/:orgId/projects', () => {
    it('creates a project and answers with the fields of the project and the role lead', async () => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, {
        name: 'Takt',
        key: 'TKT',
        description: 'Our product',
        defaultSprintDays: 14,
      }).expect(201);

      expect(projectResponseSchema.parse(res.body)).toMatchObject({
        key: 'TKT',
        name: 'Takt',
        description: 'Our product',
        defaultSprintDays: 14,
        archivedAt: null,
        isFavorite: false,
        lastOpenedAt: null,
        myRole: 'lead',
      });
    });

    it('answers with the access of a Lead with every action', async () => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      expect(projectResponseSchema.parse(res.body).access).toEqual({
        role: 'lead',
        scrumRole: null,
        permissions: [
          'view',
          'edit_issues',
          'comment',
          'move_issues',
          'rank_backlog',
          'manage_sprints',
          'check_in',
          'join_retro',
          'manage_members',
          'manage_settings',
        ],
      });
    });

    it('stores the creator as the Lead in project_members', async () => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const rows = await kit.prisma.projectMember.findMany({ where: { projectId: res.body.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        organizationId: org.id,
        membershipId: await kit.membershipIdOf(org.id, owner.email),
        role: 'lead',
      });
    });

    it('trims spaces around the name', async () => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, { name: '  Takt  ', key: 'TKT' }).expect(201);

      expect(res.body.name).toBe('Takt');
    });

    it.each([[''], ['   ']])('stores an empty description for %j', async (description) => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, {
        name: 'Takt',
        key: 'TKT',
        description,
      }).expect(201);

      expect(res.body.description).toBeNull();
    });

    it('gives a project without a sprint length 14 days', async () => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      expect(res.body.defaultSprintDays).toBe(14);
    });

    it.each([
      ['a name of one character', { name: 'T', key: 'TKT' }],
      ['a name of 65 characters', { name: 'T'.repeat(65), key: 'TKT' }],
      ['a name of spaces', { name: '   ', key: 'TKT' }],
      ['a sprint length of 10 days', { name: 'Takt', key: 'TKT', defaultSprintDays: 10 }],
      [
        'a description of 2001 characters',
        { name: 'Takt', key: 'TKT', description: 'x'.repeat(2001) },
      ],
      ['an unknown field', { name: 'Takt', key: 'TKT', archivedAt: null }],
    ])('rejects %s and creates nothing', async (_title, body) => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, body).expect(400);

      expect(errorOf(res.body).statusCode).toBe(400);
      expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(0);
    });

    it.each(['TK', 'TAKTWB'])('accepts the key %s', async (key) => {
      const { owner, org } = await anOrganization();

      const res = await create(owner.cookie, org.id, { name: 'Takt', key }).expect(201);

      expect(res.body.key).toBe(key);
    });

    it.each(['T', 'TAKTWEB', 'tkt', 'TK1', 'TK-T', 'ТКТ'])(
      'rejects the key %s with INVALID_PROJECT_KEY',
      async (key) => {
        const { owner, org } = await anOrganization();

        const res = await create(owner.cookie, org.id, { name: 'Takt', key }).expect(400);

        expect(errorOf(res.body).code).toBe('INVALID_PROJECT_KEY');
        expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(0);
      },
    );

    it('lets a Member create a project while the flag is on and makes her the Lead', async () => {
      const { org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');

      const res = await create(vera.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      expect(res.body.myRole).toBe('lead');
    });

    it('refuses a Member with PROJECT_CREATION_FORBIDDEN after the flag is switched off', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      await kit
        .send('patch', `/api/organizations/${org.id}`, owner.cookie)
        .send({ membersCanCreateProjects: false })
        .expect(200);

      const res = await create(vera.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(403);

      expect(errorOf(res.body).code).toBe('PROJECT_CREATION_FORBIDDEN');
      expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(0);
    });

    it('lets an Admin and the Owner create projects while the flag is off', async () => {
      const { owner, org } = await anOrganization();
      const boris = await kit.signUp();
      await kit.addMember(org.id, boris.email, 'admin');
      await kit
        .send('patch', `/api/organizations/${org.id}`, owner.cookie)
        .send({ membersCanCreateProjects: false })
        .expect(200);

      const byAdmin = await create(boris.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      const byOwner = await create(owner.cookie, org.id, { name: 'Other', key: 'OTH' }).expect(201);

      expect([byAdmin.body.myRole, byOwner.body.myRole]).toEqual(['lead', 'lead']);
    });

    it('answers PROJECT_KEY_TAKEN for a key that another project uses', async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await create(owner.cookie, org.id, { name: 'Again', key: 'TKT' }).expect(409);

      expect(errorOf(res.body).code).toBe('PROJECT_KEY_TAKEN');
      expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(1);
    });

    it('answers PROJECT_KEY_TAKEN for the key of an archived project', async () => {
      const { owner, org } = await anOrganization();
      await kit.prisma.project.create({
        data: {
          id: newId(),
          organizationId: org.id,
          name: 'Old',
          key: 'OLD',
          defaultSprintDays: 14,
          archivedAt: new Date(),
        },
      });

      const res = await create(owner.cookie, org.id, { name: 'New', key: 'OLD' }).expect(409);

      expect(errorOf(res.body).code).toBe('PROJECT_KEY_TAKEN');
    });

    it('allows the same key in another organization', async () => {
      const acme = await anOrganization();
      const beta = await anOrganization();
      await create(acme.owner.cookie, acme.org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await create(beta.owner.cookie, beta.org.id, {
        name: 'Takt',
        key: 'TKT',
      }).expect(201);

      expect(res.body.key).toBe('TKT');
    });

    it('creates one project out of two parallel requests with the same key', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');

      const responses = await Promise.all([
        create(owner.cookie, org.id, { name: 'First', key: 'TKT' }),
        create(vera.cookie, org.id, { name: 'Second', key: 'TKT' }),
      ]);

      expect(responses.map((res) => res.status).toSorted()).toEqual([201, 409]);
      const loser = responses.find((res) => res.status === 409)!;
      expect(errorOf(loser.body).code).toBe('PROJECT_KEY_TAKEN');
      expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(1);
      expect(await kit.prisma.projectMember.count({ where: { organizationId: org.id } })).toBe(1);
    });
  });

  describe('GET /api/organizations/:orgId/projects/key-availability', () => {
    it('reports a free key without a suggestion', async () => {
      const { owner, org } = await anOrganization();

      const res = await availability(owner.cookie, org.id, 'TKT').expect(200);

      expect(res.body).toEqual({ key: 'TKT', available: true, suggestion: null });
    });

    it('suggests the next free key for a taken one', async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      await create(owner.cookie, org.id, { name: 'Takt A', key: 'TKTA' }).expect(201);

      const res = await availability(owner.cookie, org.id, 'TKT').expect(200);

      expect(res.body).toEqual({ key: 'TKT', available: false, suggestion: 'TKTB' });
    });

    it('replaces the last letter of a taken key of six letters', async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TAKTWB' }).expect(201);

      const res = await availability(owner.cookie, org.id, 'TAKTWB').expect(200);

      expect(res.body).toEqual({ key: 'TAKTWB', available: false, suggestion: 'TAKTWA' });
    });

    it('rejects a key of a wrong format with INVALID_PROJECT_KEY', async () => {
      const { owner, org } = await anOrganization();

      const res = await availability(owner.cookie, org.id, 'tkt').expect(400);

      expect(errorOf(res.body).code).toBe('INVALID_PROJECT_KEY');
    });

    it('does not see the keys of another organization', async () => {
      const acme = await anOrganization();
      const beta = await anOrganization();
      await create(acme.owner.cookie, acme.org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await availability(beta.owner.cookie, beta.org.id, 'TKT').expect(200);

      expect(res.body.available).toBe(true);
    });
  });
  describe('GET /api/organizations/:orgId/projects/:projectKey', () => {
    const get = (cookie: string[], orgId: string, key: string) =>
      kit.send('get', `/api/organizations/${orgId}/projects/${key}`, cookie);

    it('answers with the project of the organization and the role lead of its creator', async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(owner.cookie, org.id, 'TKT').expect(200);

      expect(projectResponseSchema.parse(res.body)).toMatchObject({
        key: 'TKT',
        name: 'Takt',
        isFavorite: false,
        lastOpenedAt: null,
        myRole: 'lead',
      });
    });

    it('gives the creator the access of a Lead with every action', async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(owner.cookie, org.id, 'TKT').expect(200);

      expect(projectResponseSchema.parse(res.body).access).toEqual({
        role: 'lead',
        scrumRole: null,
        permissions: [
          'view',
          'edit_issues',
          'comment',
          'move_issues',
          'rank_backlog',
          'manage_sprints',
          'check_in',
          'join_retro',
          'manage_members',
          'manage_settings',
        ],
      });
    });

    it('gives a member of the organization outside the project a Viewer access', async () => {
      const { owner, org } = await anOrganization();
      const gleb = await kit.signUp();
      await kit.addMember(org.id, gleb.email, 'member');
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(gleb.cookie, org.id, 'TKT').expect(200);

      const body = projectResponseSchema.parse(res.body);
      expect(body.myRole).toBeNull();
      expect(body.access).toEqual({
        role: 'viewer',
        scrumRole: null,
        permissions: ['view', 'comment'],
      });
    });

    it('gives an Owner outside the project the access of a Lead', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      await create(vera.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(owner.cookie, org.id, 'TKT').expect(200);

      const body = projectResponseSchema.parse(res.body);
      expect(body.myRole).toBeNull();
      expect(body.access.role).toBe('lead');
      expect(body.access.scrumRole).toBeNull();
    });

    it('gives an Admin with the explicit Viewer role the access of a Lead', async () => {
      const { owner, org } = await anOrganization();
      const boris = await kit.signUp();
      await kit.addMember(org.id, boris.email, 'admin');
      const created = await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      await kit.prisma.projectMember.create({
        data: {
          id: newId(),
          organizationId: org.id,
          projectId: created.body.id,
          membershipId: await kit.membershipIdOf(org.id, boris.email),
          role: 'viewer',
        },
      });

      const res = await get(boris.cookie, org.id, 'TKT').expect(200);

      const body = projectResponseSchema.parse(res.body);
      expect(body.myRole).toBe('viewer');
      expect(body.access.role).toBe('lead');
    });

    it('gives another member of the organization an empty role', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(vera.cookie, org.id, 'TKT').expect(200);

      expect(res.body.myRole).toBeNull();
    });

    it.each(['NOPE', 'tkt'])('answers 404 PROJECT_NOT_FOUND for the key %s', async (key) => {
      const { owner, org } = await anOrganization();

      const res = await get(owner.cookie, org.id, key).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND for the key of a project of another organization of the user', async () => {
      const owner = await kit.signUp();
      const acme = await kit.createOrganization(owner.cookie, 'Acme');
      const beta = await kit.createOrganization(owner.cookie, 'Beta');
      await create(owner.cookie, beta.id, { name: 'Takt', key: 'TKT' }).expect(201);

      const res = await get(owner.cookie, acme.id, 'TKT').expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('GET /api/organizations/:orgId/projects', () => {
    const list = (cookie: string[], orgId: string) =>
      kit.send('get', `/api/organizations/${orgId}/projects`, cookie);
    const keysOf = (body: unknown) => projectsResponseSchema.parse(body).map((item) => item.key);

    it('shows a Member the projects they do not belong to', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      await create(owner.cookie, org.id, { name: 'Web', key: 'WEB' }).expect(201);

      const res = await list(vera.cookie, org.id).expect(200);

      expect(keysOf(res.body).toSorted()).toEqual(['TKT', 'WEB']);
    });

    it('orders the projects by the opening of the user', async () => {
      const { owner, org } = await anOrganization();
      const membershipId = await kit.membershipIdOf(org.id, owner.email);
      const ids: Record<string, string> = {};
      for (const key of ['AAA', 'BBB', 'CCC']) {
        const res = await create(owner.cookie, org.id, { name: `Project ${key}`, key }).expect(201);
        ids[key] = res.body.id;
      }
      for (const [key, at] of [
        ['AAA', '2026-12-10T10:00:00Z'],
        ['BBB', '2026-12-11T10:00:00Z'],
      ] as const) {
        await kit.prisma.projectUserState.create({
          data: {
            organizationId: org.id,
            projectId: ids[key]!,
            membershipId,
            lastOpenedAt: new Date(at),
          },
        });
      }

      const res = await list(owner.cookie, org.id).expect(200);

      expect(keysOf(res.body)).toEqual(['BBB', 'AAA', 'CCC']);
    });

    it('does not show the marks of other users', async () => {
      const { owner, org } = await anOrganization();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      const project = await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      await kit.prisma.projectUserState.create({
        data: {
          organizationId: org.id,
          projectId: project.body.id,
          membershipId: await kit.membershipIdOf(org.id, owner.email),
          favoritedAt: new Date(),
          lastOpenedAt: new Date(),
        },
      });

      const res = await list(vera.cookie, org.id).expect(200);

      expect(projectsResponseSchema.parse(res.body)[0]).toMatchObject({
        key: 'TKT',
        isFavorite: false,
        lastOpenedAt: null,
      });
    });

    it('does not list the projects of another organization of the user', async () => {
      const owner = await kit.signUp();
      const acme = await kit.createOrganization(owner.cookie, 'Acme');
      const beta = await kit.createOrganization(owner.cookie, 'Beta');
      await create(owner.cookie, beta.id, { name: 'Bet', key: 'BET' }).expect(201);

      const res = await list(owner.cookie, acme.id).expect(200);

      expect(keysOf(res.body)).toEqual([]);
    });
  });

  describe('favorite and visit marks', () => {
    const path = (orgId: string, key: string, action: 'favorite' | 'visit') =>
      `/api/organizations/${orgId}/projects/${key}/${action}`;
    const listOf = async (cookie: string[], orgId: string) =>
      projectsResponseSchema.parse(
        (await kit.send('get', `/api/organizations/${orgId}/projects`, cookie)).body,
      );
    const aProject = async () => {
      const { owner, org } = await anOrganization();
      await create(owner.cookie, org.id, { name: 'Takt', key: 'TKT' }).expect(201);
      return { owner, org };
    };

    it('lets a member of the organization outside the project mark and open it', async () => {
      const { org } = await aProject();
      const gleb = await kit.signUp();
      await kit.addMember(org.id, gleb.email, 'member');

      const statuses = [
        (await kit.send('put', path(org.id, 'TKT', 'favorite'), gleb.cookie)).status,
        (await kit.send('delete', path(org.id, 'TKT', 'favorite'), gleb.cookie)).status,
        (await kit.send('put', path(org.id, 'TKT', 'visit'), gleb.cookie)).status,
      ];
      expect(statuses).toEqual([204, 204, 204]);
    });

    it('answers 404 PROJECT_NOT_FOUND for the mark of an unknown project', async () => {
      const { owner, org } = await aProject();

      const res = await kit.send('put', path(org.id, 'NOPE', 'favorite'), owner.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });

    it('marks a project as favorite and shows it in the list', async () => {
      const { owner, org } = await aProject();

      await kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      expect((await listOf(owner.cookie, org.id))[0]).toMatchObject({
        key: 'TKT',
        isFavorite: true,
      });
    });

    it('shows the favorite mark in the project itself', async () => {
      const { owner, org } = await aProject();
      await kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      const res = await kit.send('get', `/api/organizations/${org.id}/projects/TKT`, owner.cookie);

      expect(res.body.isFavorite).toBe(true);
    });

    it('keeps the project favorite after a repeated mark', async () => {
      const { owner, org } = await aProject();
      await kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      await kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      expect((await listOf(owner.cookie, org.id))[0]!.isFavorite).toBe(true);
    });

    it('removes the favorite mark', async () => {
      const { owner, org } = await aProject();
      await kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      await kit.send('delete', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      expect((await listOf(owner.cookie, org.id))[0]!.isFavorite).toBe(false);
    });

    it('accepts the removal of a mark that is absent', async () => {
      const { owner, org } = await aProject();

      await kit.send('delete', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204);

      expect((await listOf(owner.cookie, org.id))[0]!.isFavorite).toBe(false);
    });

    it('does not change the marks of other members', async () => {
      const { owner, org } = await aProject();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');

      await kit.send('put', path(org.id, 'TKT', 'favorite'), vera.cookie).expect(204);

      expect((await listOf(owner.cookie, org.id))[0]!.isFavorite).toBe(false);
    });

    it('records the time of the request as the last opening', async () => {
      const { owner, org } = await aProject();
      const before = Date.now();

      await kit.send('put', path(org.id, 'TKT', 'visit'), owner.cookie).expect(204);

      const opened = new Date((await listOf(owner.cookie, org.id))[0]!.lastOpenedAt!).getTime();
      expect(opened).toBeGreaterThanOrEqual(before - 1000);
      expect(opened).toBeLessThanOrEqual(Date.now() + 1000);
    });

    it('keeps both the favorite mark and the opening when they are recorded at the same time', async () => {
      for (let round = 0; round < 15; round += 1) {
        const { owner, org } = await aProject();

        await Promise.all([
          kit.send('put', path(org.id, 'TKT', 'favorite'), owner.cookie).expect(204),
          kit.send('put', path(org.id, 'TKT', 'visit'), owner.cookie).expect(204),
        ]);

        expect((await listOf(owner.cookie, org.id))[0]).toMatchObject({
          isFavorite: true,
          lastOpenedAt: expect.any(String),
        });
      }
    });

    it.each([
      ['put', 'favorite'],
      ['delete', 'favorite'],
      ['put', 'visit'],
    ] as const)(
      'answers 404 PROJECT_NOT_FOUND to %s %s of an unknown key',
      async (method, action) => {
        const { owner, org } = await aProject();

        const res = await kit.send(method, path(org.id, 'NOPE', action), owner.cookie).expect(404);

        expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
      },
    );
  });

  describe('a text that cannot be stored', () => {
    it.each([
      ['name', { name: 'а\u0000б' }],
      ['description', { description: 'а\u0000б' }],
    ])('answers 400 for NUL in the %s and creates nothing', async (_field, bad) => {
      const { owner, org } = await anOrganization();
      const good = { name: 'Takt', key: 'TKT', description: 'аб' };

      await create(owner.cookie, org.id, { ...good, ...bad }).expect(400);

      expect(await kit.prisma.project.count({ where: { organizationId: org.id } })).toBe(0);
      await create(owner.cookie, org.id, good).expect(201);
    });
  });
});
