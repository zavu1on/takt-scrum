import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, organizationResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

describe('leaving and ownership transfer (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Anna owns "Acme"; Boris is a Member. */
  const aTeam = async () => {
    const anna = await kit.signUp();
    const boris = await kit.signUp();
    const org = await kit.createOrganization(anna.cookie);
    await kit.addMember(org.id, boris.email, 'member');
    return { anna, boris, org };
  };
  const rolesOf = async (organizationId: string) => {
    const rows = await kit.prisma.membership.findMany({
      where: { organizationId, status: 'active' },
    });
    const users = await kit.prisma.user.findMany({
      where: { id: { in: rows.map((row) => row.userId) } },
    });
    return Object.fromEntries(
      rows.map((row) => [users.find((user) => user.id === row.userId)!.email, row.role]),
    );
  };

  describe('POST /api/organizations/:orgId/leave', () => {
    it('lets a Member leave and then hides the organization from them', async () => {
      const { boris, org } = await aTeam();

      await kit.send('post', `/api/organizations/${org.id}/leave`, boris.cookie).expect(204);

      const res = await kit.send('get', `/api/organizations/${org.id}`, boris.cookie);
      expect(res.status).toBe(404);
    });

    it('does not let the Owner leave', async () => {
      const { anna, org } = await aTeam();

      const res = await kit
        .send('post', `/api/organizations/${org.id}/leave`, anna.cookie)
        .expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('OWNER_CANNOT_LEAVE');
      expect(Object.values(await rolesOf(org.id))).toContain('owner');
      await kit.send('get', `/api/organizations/${org.id}`, anna.cookie).expect(200);
    });
  });

  describe('POST /api/organizations/:orgId/ownership-transfer', () => {
    it('makes the target the Owner and the former Owner an Admin', async () => {
      const { anna, boris, org } = await aTeam();
      const target = await kit.membershipIdOf(org.id, boris.email);

      const res = await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, anna.cookie)
        .send({ membershipId: target })
        .expect(200);

      expect(organizationResponseSchema.parse(res.body).role).toBe('admin');
      expect(await rolesOf(org.id)).toEqual({ [anna.email]: 'admin', [boris.email]: 'owner' });
    });

    it('lets the former Owner leave after the transfer', async () => {
      const { anna, boris, org } = await aTeam();
      await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, boris.email) })
        .expect(200);

      const res = await kit.send('post', `/api/organizations/${org.id}/leave`, anna.cookie);
      expect(res.status).toBe(204);
    });

    it('rejects a member of another organization and keeps the roles', async () => {
      const { anna, org } = await aTeam();
      const other = await kit.signUp();
      const otherOrg = await kit.createOrganization(other.cookie);
      const stranger = await kit.membershipIdOf(otherOrg.id, other.email);

      const res = await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, anna.cookie)
        .send({ membershipId: stranger })
        .expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('INVALID_TRANSFER_TARGET');
      expect(await rolesOf(org.id)).toMatchObject({ [anna.email]: 'owner' });
    });

    it('rejects the Owner as the target', async () => {
      const { anna, org } = await aTeam();

      const res = await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, anna.email) })
        .expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('INVALID_TRANSFER_TARGET');
    });

    it('refuses an Admin with FORBIDDEN_ROLE', async () => {
      const { anna, boris, org } = await aTeam();
      await kit.prisma.membership.updateMany({
        where: { organizationId: org.id, role: 'member' },
        data: { role: 'admin' },
      });

      const res = await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, boris.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, anna.email) })
        .expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('FORBIDDEN_ROLE');
      expect(await rolesOf(org.id)).toEqual({ [anna.email]: 'owner', [boris.email]: 'admin' });
    });
  });
});
