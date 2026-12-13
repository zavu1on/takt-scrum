import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, memberResponseSchema, membersResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

describe('members (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Anna owns "Acme", Boris is an Admin and Vera is a Member. */
  const aTeam = async () => {
    const anna = await kit.signUp({ name: 'Anna' });
    const boris = await kit.signUp({ name: 'Boris' });
    const vera = await kit.signUp({ name: 'Vera' });
    const org = await kit.createOrganization(anna.cookie);
    await kit.addMember(org.id, boris.email, 'admin');
    await kit.addMember(org.id, vera.email, 'member');
    const ids = {
      anna: await kit.membershipIdOf(org.id, anna.email),
      boris: await kit.membershipIdOf(org.id, boris.email),
      vera: await kit.membershipIdOf(org.id, vera.email),
    };
    return { anna, boris, vera, org, ids };
  };
  const members = (orgId: string, membershipId: string) =>
    `/api/organizations/${orgId}/members/${membershipId}`;
  const codeOf = (body: unknown) => apiErrorSchema.parse(body).code;

  describe('GET /api/organizations/:orgId/members', () => {
    it('shows a Member the active members with names, emails and roles', async () => {
      const { anna, boris, vera, org } = await aTeam();

      const res = await kit
        .send('get', `/api/organizations/${org.id}/members`, vera.cookie)
        .expect(200);

      const list = membersResponseSchema.parse(res.body);
      expect(list.map(({ name, email, role }) => ({ name, email, role }))).toEqual([
        { name: 'Anna', email: anna.email, role: 'owner' },
        { name: 'Boris', email: boris.email, role: 'admin' },
        { name: 'Vera', email: vera.email, role: 'member' },
      ]);
    });

    it('does not show a removed member', async () => {
      const { anna, vera, org, ids } = await aTeam();
      await kit.send('delete', members(org.id, ids.vera), anna.cookie).expect(204);

      const res = await kit
        .send('get', `/api/organizations/${org.id}/members`, anna.cookie)
        .expect(200);

      expect(membersResponseSchema.parse(res.body).map((m) => m.email)).not.toContain(vera.email);
    });
  });

  describe('PATCH /api/organizations/:orgId/members/:membershipId', () => {
    it('lets an Admin promote a Member', async () => {
      const { boris, org, ids } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, ids.vera), boris.cookie)
        .send({ role: 'admin' })
        .expect(200);

      expect(memberResponseSchema.parse(res.body)).toMatchObject({
        membershipId: ids.vera,
        role: 'admin',
      });
    });

    it('does not let an Admin change the Owner', async () => {
      const { boris, org, ids } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, ids.anna), boris.cookie)
        .send({ role: 'member' })
        .expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_ROLE');
      expect(
        (await kit.prisma.membership.findUniqueOrThrow({ where: { id: ids.anna } })).role,
      ).toBe('owner');
    });

    it('does not let a Member change a role', async () => {
      const { vera, org, ids } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, ids.boris), vera.cookie)
        .send({ role: 'member' })
        .expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_ROLE');
    });

    it('does not assign the role owner', async () => {
      const { anna, org, ids } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, ids.vera), anna.cookie)
        .send({ role: 'owner' });

      expect(res.status).toBe(400);
      expect(
        (await kit.prisma.membership.findUniqueOrThrow({ where: { id: ids.vera } })).role,
      ).toBe('member');
    });

    it('does not let the Owner demote themselves', async () => {
      const { anna, org, ids } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, ids.anna), anna.cookie)
        .send({ role: 'admin' })
        .expect(409);

      expect(codeOf(res.body)).toBe('OWNER_ROLE_LOCKED');
    });

    it('answers 404 for a membership that is not in the organization', async () => {
      const { anna, org } = await aTeam();

      const res = await kit
        .send('patch', members(org.id, 'unknown'), anna.cookie)
        .send({ role: 'admin' });

      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /api/organizations/:orgId/members/:membershipId', () => {
    it('lets the Owner remove a member, who then loses access', async () => {
      const { anna, vera, org, ids } = await aTeam();

      await kit.send('delete', members(org.id, ids.vera), anna.cookie).expect(204);

      await kit.send('get', `/api/organizations/${org.id}`, vera.cookie).expect(404);
      const row = await kit.prisma.membership.findUniqueOrThrow({ where: { id: ids.vera } });
      expect(row.status).toBe('removed');
      expect(row.removedAt).not.toBeNull();
    });

    it('does not let an Admin remove the Owner', async () => {
      const { boris, org, ids } = await aTeam();

      const res = await kit.send('delete', members(org.id, ids.anna), boris.cookie).expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_ROLE');
    });

    it.each(['anna', 'boris'] as const)('does not let %s remove themselves', async (who) => {
      const team = await aTeam();

      const res = await kit
        .send('delete', members(team.org.id, team.ids[who]), team[who].cookie)
        .expect(409);

      expect(codeOf(res.body)).toBe('CANNOT_REMOVE_SELF');
    });

    it('does not let a Member remove another member', async () => {
      const { vera, org, ids } = await aTeam();

      const res = await kit.send('delete', members(org.id, ids.boris), vera.cookie).expect(403);

      expect(codeOf(res.body)).toBe('FORBIDDEN_ROLE');
    });
  });
});
