import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  projectMemberResponseSchema,
  projectMembersResponseSchema,
  projectResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, PASSWORD } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { ProjectRepository } from '../application/ports/project.repository.js';

describe('project members (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const errorOf = (body: unknown) => apiErrorSchema.parse(body);
  const membersUrl = (orgId: string, key = 'TKT') =>
    `/api/organizations/${orgId}/projects/${key}/members`;

  /**
   * "Acme" with the Owner Anna, who created `TKT` and is its Lead. Boris is Admin of "Acme".
   * Vera and Gleb are Members of "Acme" and are not in `TKT`.
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const boris = await kit.signUp({ name: 'Борис' });
    const vera = await kit.signUp({ name: 'Вера' });
    const gleb = await kit.signUp({ name: 'Глеб' });
    await kit.addMember(org.id, boris.email, 'admin');
    await kit.addMember(org.id, vera.email, 'member');
    await kit.addMember(org.id, gleb.email, 'member');
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'Takt', key: 'TKT' })
      .expect(201);
    const ids = {
      anna: await kit.membershipIdOf(org.id, anna.email),
      boris: await kit.membershipIdOf(org.id, boris.email),
      vera: await kit.membershipIdOf(org.id, vera.email),
      gleb: await kit.membershipIdOf(org.id, gleb.email),
    };
    const add = (cookie: string[], body: object) =>
      kit.send('post', membersUrl(org.id), cookie).send(body);
    const change = (cookie: string[], membershipId: string, body: object) =>
      kit.send('patch', `${membersUrl(org.id)}/${membershipId}`, cookie).send(body);
    const remove = (cookie: string[], membershipId: string) =>
      kit.send('delete', `${membersUrl(org.id)}/${membershipId}`, cookie);
    const list = async (cookie: string[]) =>
      projectMembersResponseSchema.parse(
        (await kit.send('get', membersUrl(org.id), cookie).expect(200)).body,
      );
    const accessOf = async (cookie: string[]) =>
      projectResponseSchema.parse(
        (await kit.send('get', `/api/organizations/${org.id}/projects/TKT`, cookie).expect(200))
          .body,
      ).access;
    return { org, anna, boris, vera, gleb, ids, add, change, remove, list, accessOf };
  };

  describe('GET /members', () => {
    it('lets an organization member outside the project read the members, Lead first', async () => {
      const w = await world();
      await w
        .add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member', scrumRole: 'developer' })
        .expect(201);

      const members = await w.list(w.gleb.cookie);

      expect(members.map((m) => [m.name, m.role, m.scrumRole])).toEqual([
        ['Анна', 'lead', null],
        ['Вера', 'member', 'developer'],
      ]);
      expect(members[1]).toMatchObject({ membershipId: w.ids.vera, avatarUrl: null });
      expect(members[1]!.email).toBe(w.vera.email);
    });

    it('does not list an Admin who is not in the project', async () => {
      const w = await world();

      const members = await w.list(w.anna.cookie);

      expect(members.map((m) => m.membershipId)).toEqual([w.ids.anna]);
    });

    it('answers 404 PROJECT_NOT_FOUND for an unknown project', async () => {
      const w = await world();

      const res = await kit.send('get', membersUrl(w.org.id, 'NOPE'), w.gleb.cookie).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('POST /members', () => {
    it('lets a Lead add a member with a role and a scrum role, who then gets that access', async () => {
      const w = await world();

      const res = await w
        .add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member', scrumRole: 'scrum_master' })
        .expect(201);

      expect(projectMemberResponseSchema.parse(res.body)).toMatchObject({
        membershipId: w.ids.vera,
        name: 'Вера',
        role: 'member',
        scrumRole: 'scrum_master',
      });
      expect((await w.list(w.anna.cookie)).map((m) => m.membershipId)).toContain(w.ids.vera);
      expect(await w.accessOf(w.vera.cookie)).toMatchObject({
        role: 'member',
        scrumRole: 'scrum_master',
      });
    });

    it('adds a member without a scrum role', async () => {
      const w = await world();

      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'viewer' }).expect(201);

      const vera = (await w.list(w.anna.cookie)).find((m) => m.membershipId === w.ids.vera);
      expect(vera).toMatchObject({ role: 'viewer', scrumRole: null });
    });

    it('lets an Admin outside the project add a member', async () => {
      const w = await world();

      const res = await w
        .add(w.boris.cookie, { membershipId: w.ids.vera, role: 'member' })
        .expect(201);

      expect(projectMemberResponseSchema.parse(res.body).membershipId).toBe(w.ids.vera);
    });

    it.each([
      ['the role owner', { role: 'owner' }],
      ['the scrum role tester', { role: 'member', scrumRole: 'tester' }],
    ])('answers 400 for %s and keeps the members', async (_name, extra) => {
      const w = await world();

      await w.add(w.anna.cookie, { membershipId: w.ids.vera, ...extra }).expect(400);

      expect((await w.list(w.anna.cookie)).map((m) => m.membershipId)).toEqual([w.ids.anna]);
    });

    it('answers 409 ALREADY_PROJECT_MEMBER for a member who is in the project and keeps the role', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      const res = await w
        .add(w.anna.cookie, { membershipId: w.ids.vera, role: 'lead' })
        .expect(409);

      expect(errorOf(res.body).code).toBe('ALREADY_PROJECT_MEMBER');
      expect((await w.list(w.anna.cookie)).find((m) => m.membershipId === w.ids.vera)?.role).toBe(
        'member',
      );
    });

    it('answers 404 ORGANIZATION_MEMBER_NOT_FOUND for a removed member of the organization', async () => {
      const w = await world();
      await kit.prisma.membership.update({
        where: { id: w.ids.vera },
        data: { status: 'removed', removedAt: new Date() },
      });

      const res = await w
        .add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' })
        .expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_MEMBER_NOT_FOUND');
    });

    it('answers 404 ORGANIZATION_MEMBER_NOT_FOUND for a member of another organization', async () => {
      const w = await world();
      const dina = await kit.signUp({ name: 'Дина' });
      const beta = await kit.createOrganization(dina.cookie, 'Beta');
      const dinaMembership = await kit.membershipIdOf(beta.id, dina.email);

      const res = await w
        .add(w.anna.cookie, { membershipId: dinaMembership, role: 'member' })
        .expect(404);

      expect(errorOf(res.body).code).toBe('ORGANIZATION_MEMBER_NOT_FOUND');
      expect(
        await kit.prisma.projectMember.count({ where: { membershipId: dinaMembership } }),
      ).toBe(0);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an organization member outside the project', async () => {
      const w = await world();

      const res = await w
        .add(w.gleb.cookie, { membershipId: w.ids.vera, role: 'member' })
        .expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await w.list(w.anna.cookie)).toHaveLength(1);
    });

    it('answers 404 PROJECT_NOT_FOUND before the role check for an unknown project', async () => {
      const w = await world();

      const res = await kit
        .send('post', membersUrl(w.org.id, 'NOPE'), w.gleb.cookie)
        .send({ membershipId: w.ids.vera, role: 'member' })
        .expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('PATCH /members/:membershipId', () => {
    it('changes the role, and the access of the member follows', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      const res = await w.change(w.anna.cookie, w.ids.vera, { role: 'viewer' }).expect(200);

      expect(projectMemberResponseSchema.parse(res.body).role).toBe('viewer');
      expect((await w.accessOf(w.vera.cookie)).role).toBe('viewer');
    });

    it('assigns the scrum role and then clears it', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      const assigned = await w
        .change(w.anna.cookie, w.ids.vera, { scrumRole: 'product_owner' })
        .expect(200);
      const cleared = await w.change(w.anna.cookie, w.ids.vera, { scrumRole: null }).expect(200);

      expect(projectMemberResponseSchema.parse(assigned.body).scrumRole).toBe('product_owner');
      expect(projectMemberResponseSchema.parse(cleared.body).scrumRole).toBeNull();
    });

    it('allows two Product Owners', async () => {
      const w = await world();
      await w
        .add(w.anna.cookie, {
          membershipId: w.ids.vera,
          role: 'member',
          scrumRole: 'product_owner',
        })
        .expect(201);
      await w.add(w.anna.cookie, { membershipId: w.ids.gleb, role: 'member' }).expect(201);

      await w.change(w.anna.cookie, w.ids.gleb, { scrumRole: 'product_owner' }).expect(200);

      const owners = (await w.list(w.anna.cookie)).filter((m) => m.scrumRole === 'product_owner');
      expect(owners).toHaveLength(2);
    });

    it('answers 404 PROJECT_MEMBER_NOT_FOUND for a membership outside the project', async () => {
      const w = await world();

      const res = await w.change(w.anna.cookie, w.ids.gleb, { role: 'viewer' }).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_MEMBER_NOT_FOUND');
    });

    it('answers 404 PROJECT_MEMBER_NOT_FOUND when the id is not a UUID', async () => {
      const w = await world();

      const res = await w.change(w.anna.cookie, 'vera', { role: 'viewer' }).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_MEMBER_NOT_FOUND');
    });

    it('answers 409 LAST_PROJECT_LEAD when the only Lead demotes themselves', async () => {
      const w = await world();

      const res = await w.change(w.anna.cookie, w.ids.anna, { role: 'member' }).expect(409);

      expect(errorOf(res.body).code).toBe('LAST_PROJECT_LEAD');
      expect((await w.list(w.anna.cookie))[0]).toMatchObject({ name: 'Анна', role: 'lead' });
    });

    it('lets one of two Leads demote themselves', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'lead' }).expect(201);

      await w.change(w.anna.cookie, w.ids.anna, { role: 'member' }).expect(200);

      const leads = (await w.list(w.vera.cookie)).filter((m) => m.role === 'lead');
      expect(leads.map((m) => m.name)).toEqual(['Вера']);
    });

    it('lets only one of two Leads demote the other at the same time', async () => {
      const w = await world();
      // Anna is Owner and Boris is Admin, so both keep the right to manage members whoever wins.
      await w.add(w.anna.cookie, { membershipId: w.ids.boris, role: 'lead' }).expect(201);

      const [byAnna, byBoris] = await Promise.all([
        w.change(w.anna.cookie, w.ids.boris, { role: 'member' }),
        w.change(w.boris.cookie, w.ids.anna, { role: 'member' }),
      ]);

      expect([byAnna.status, byBoris.status].toSorted()).toEqual([200, 409]);
      const refused = byAnna.status === 409 ? byAnna : byBoris;
      expect(errorOf(refused.body).code).toBe('LAST_PROJECT_LEAD');
      const leads = await kit.prisma.projectMember.count({
        where: { role: 'lead', organizationId: w.org.id },
      });
      expect(leads).toBe(1);
    });

    it('refuses the loser of a parallel demotion with 409 or, when Vera lost the Lead first, 403', async () => {
      const w = await world();
      // Vera is only a Member of the organization, so the guard may refuse her after Anna won.
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'lead' }).expect(201);

      const [byAnna, byVera] = await Promise.all([
        w.change(w.anna.cookie, w.ids.vera, { role: 'member' }),
        w.change(w.vera.cookie, w.ids.anna, { role: 'member' }),
      ]);

      const statuses = [byAnna.status, byVera.status];
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      const refused = byAnna.status === 200 ? byVera : byAnna;
      expect(['LAST_PROJECT_LEAD', 'FORBIDDEN_PROJECT_ROLE']).toContain(errorOf(refused.body).code);
      expect([403, 409]).toContain(refused.status);
      const leads = await kit.prisma.projectMember.count({
        where: { role: 'lead', organizationId: w.org.id },
      });
      expect(leads).toBe(1);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an explicit Member and keeps the role', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);
      await w.add(w.anna.cookie, { membershipId: w.ids.gleb, role: 'member' }).expect(201);

      const res = await w.change(w.vera.cookie, w.ids.gleb, { role: 'viewer' }).expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect((await w.list(w.anna.cookie)).find((m) => m.membershipId === w.ids.gleb)?.role).toBe(
        'member',
      );
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an implicit Viewer', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      const res = await w.change(w.gleb.cookie, w.ids.vera, { role: 'viewer' }).expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
    });
  });

  describe('DELETE /members/:membershipId', () => {
    it('removes a member, who then has the Viewer access', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      await w.remove(w.anna.cookie, w.ids.vera).expect(204);

      expect((await w.list(w.anna.cookie)).map((m) => m.membershipId)).toEqual([w.ids.anna]);
      expect((await w.accessOf(w.vera.cookie)).role).toBe('viewer');
    });

    it('answers 404 PROJECT_MEMBER_NOT_FOUND for a membership outside the project', async () => {
      const w = await world();

      const res = await w.remove(w.anna.cookie, w.ids.gleb).expect(404);

      expect(errorOf(res.body).code).toBe('PROJECT_MEMBER_NOT_FOUND');
    });

    it('lets an Admin not remove the last Lead and answers 409 LAST_PROJECT_LEAD', async () => {
      const w = await world();

      const res = await w.remove(w.boris.cookie, w.ids.anna).expect(409);

      expect(errorOf(res.body).code).toBe('LAST_PROJECT_LEAD');
      expect(await w.list(w.anna.cookie)).toHaveLength(1);
    });

    it('answers 403 FORBIDDEN_PROJECT_ROLE to an implicit Viewer and keeps the members', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);

      const res = await w.remove(w.gleb.cookie, w.ids.vera).expect(403);

      expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
      expect(await w.list(w.anna.cookie)).toHaveLength(2);
    });
  });

  describe('when a member leaves the organization', () => {
    /** Vera is a Member of `TKT` and the Lead of `WEB`, which Anna created and left. */
    const withVeraInTwoProjects = async () => {
      const w = await world();
      const url = `/api/organizations/${w.org.id}/projects`;
      await kit.send('post', url, w.anna.cookie).send({ name: 'Web', key: 'WEB' }).expect(201);
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);
      await kit
        .send('post', membersUrl(w.org.id, 'WEB'), w.anna.cookie)
        .send({ membershipId: w.ids.vera, role: 'lead' })
        .expect(201);
      await kit
        .send('delete', `${membersUrl(w.org.id, 'WEB')}/${w.ids.anna}`, w.anna.cookie)
        .expect(204);
      const membershipsOf = async (key: string) =>
        (
          await kit.prisma.projectMember.findMany({
            where: { project: { organizationId: w.org.id, key } },
          })
        ).map((row) => row.membershipId);
      return { ...w, membershipsOf };
    };

    it('takes the removed member out of every project of the organization', async () => {
      const w = await withVeraInTwoProjects();

      await kit
        .send('delete', `/api/organizations/${w.org.id}/members/${w.ids.vera}`, w.anna.cookie)
        .expect(204);

      expect(await w.membershipsOf('TKT')).toEqual([w.ids.anna]);
      expect(await w.membershipsOf('WEB')).toEqual([]);
    });

    it('takes the member who leaves out of the projects', async () => {
      const w = await withVeraInTwoProjects();

      await kit.send('post', `/api/organizations/${w.org.id}/leave`, w.vera.cookie).expect(204);

      expect(await w.membershipsOf('TKT')).toEqual([w.ids.anna]);
      expect(await w.membershipsOf('WEB')).toEqual([]);
    });

    it('takes the member whose account is deleted out of the projects', async () => {
      const w = await withVeraInTwoProjects();

      await kit
        .send('delete', '/api/me', w.vera.cookie)
        .send({ password: PASSWORD })
        .set('Origin', ORIGIN)
        .expect(204);

      expect(await w.membershipsOf('TKT')).toEqual([w.ids.anna]);
      expect(await w.membershipsOf('WEB')).toEqual([]);
    });

    it('lets the Owner add a new Lead to a project whose last Lead left', async () => {
      const w = await withVeraInTwoProjects();
      await kit
        .send('delete', `/api/organizations/${w.org.id}/members/${w.ids.vera}`, w.anna.cookie)
        .expect(204);

      const list = projectMembersResponseSchema.parse(
        (await kit.send('get', membersUrl(w.org.id, 'WEB'), w.anna.cookie).expect(200)).body,
      );
      expect(list.filter((member) => member.role === 'lead')).toEqual([]);
      await kit
        .send('post', membersUrl(w.org.id, 'WEB'), w.anna.cookie)
        .send({ membershipId: w.ids.boris, role: 'lead' })
        .expect(201);
    });

    it('does not give the roles back to a member who is invited again', async () => {
      const w = await withVeraInTwoProjects();
      await kit.verifyEmail(w.anna.email);
      await kit.verifyEmail(w.vera.email);
      await kit
        .send('delete', `/api/organizations/${w.org.id}/members/${w.ids.vera}`, w.anna.cookie)
        .expect(204);
      const invited = await kit
        .send('post', `/api/organizations/${w.org.id}/invitations`, w.anna.cookie)
        .send({ emails: [w.vera.email], role: 'member' })
        .expect(201);

      await kit
        .send(
          'post',
          `/api/me/invitations/${(invited.body as { id: string }[])[0]!.id}/accept`,
          w.vera.cookie,
        )
        .expect(200);

      expect(await w.membershipsOf('TKT')).toEqual([w.ids.anna]);
      expect((await w.accessOf(w.vera.cookie)).role).toBe('viewer');
    });
  });

  it('uses a random UUID that is no membership as a missing member', async () => {
    const w = await world();

    const res = await w.remove(w.anna.cookie, randomUUID()).expect(404);

    expect(errorOf(res.body).code).toBe('PROJECT_MEMBER_NOT_FOUND');
  });
  describe('concurrent departure of a member', () => {
    /** A departure transaction that stops after it has loaded the projects and waits for `release`. */
    const startDeparture = async (w: Awaited<ReturnType<typeof world>>, departing: string) => {
      const projects = app.get(ProjectRepository);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let loaded!: () => void;
      const hasLoaded = new Promise<void>((resolve) => (loaded = resolve));
      const done = kit.prisma.atomically(async () => {
        const found = await projects.findByMembershipsForUpdate(w.org.id, [departing]);
        loaded();
        await gate;
        for (const project of found) {
          project.dropMemberships([departing]);
          await projects.save(project);
        }
      });
      await hasLoaded;
      return { release, done };
    };
    /** @returns true when the promise is still pending after the delay */
    const stillPending = async (promise: PromiseLike<unknown>, ms = 300) =>
      Promise.race([
        Promise.resolve(promise).then(() => false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), ms)),
      ]);
    const rolesOf = async (orgId: string) =>
      Object.fromEntries(
        (await kit.prisma.projectMember.findMany({ where: { organizationId: orgId } })).map(
          (row) => [row.membershipId, row.role],
        ),
      );

    it('keeps a role change that a Lead commits while the departure is running', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);
      await w.add(w.anna.cookie, { membershipId: w.ids.gleb, role: 'member' }).expect(201);
      const departure = await startDeparture(w, w.ids.vera);
      try {
        const change = Promise.resolve(w.change(w.anna.cookie, w.ids.gleb, { role: 'viewer' }));

        expect(await stillPending(change)).toBe(true);
        departure.release();
        await departure.done;
        expect((await change).status).toBe(200);
      } finally {
        departure.release();
      }

      expect(await rolesOf(w.org.id)).toEqual({
        [w.ids.anna]: 'lead',
        [w.ids.gleb]: 'viewer',
      });
    });

    it('keeps a member that a Lead adds while the departure is running', async () => {
      const w = await world();
      await w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }).expect(201);
      const departure = await startDeparture(w, w.ids.vera);
      try {
        const add = Promise.resolve(
          w.add(w.anna.cookie, { membershipId: w.ids.gleb, role: 'member' }),
        );

        expect(await stillPending(add)).toBe(true);
        departure.release();
        await departure.done;
        expect((await add).status).toBe(201);
      } finally {
        departure.release();
      }

      expect(await rolesOf(w.org.id)).toEqual({
        [w.ids.anna]: 'lead',
        [w.ids.gleb]: 'member',
      });
    });

    it('refuses to add a member whose departure is committed while the add waits for the project', async () => {
      const w = await world();
      const projects = app.get(ProjectRepository);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let loaded!: () => void;
      const hasLoaded = new Promise<void>((resolve) => (loaded = resolve));
      const departure = kit.prisma.atomically(async () => {
        await kit.prisma.db.membership.update({
          where: { id: w.ids.vera },
          data: { status: 'removed', removedAt: new Date() },
        });
        await projects.findByMembershipsForUpdate(w.org.id, [w.ids.vera]);
        loaded();
        await gate;
      });
      await hasLoaded;
      let res;
      try {
        const add = Promise.resolve(
          w.add(w.anna.cookie, { membershipId: w.ids.vera, role: 'member' }),
        );

        expect(await stillPending(add)).toBe(true);
        release();
        await departure;
        res = await add;
      } finally {
        release();
      }

      expect(res.status).toBe(404);
      expect(errorOf(res.body).code).toBe('ORGANIZATION_MEMBER_NOT_FOUND');
      expect(await rolesOf(w.org.id)).toEqual({ [w.ids.anna]: 'lead' });
    });
  });
});
