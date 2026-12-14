import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

/** The fields of the issue card that the tests read. */
interface Card {
  assignee: { userId: string; name: string } | null;
}

describe('assignee release (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * Anna owns "Acme" with `TKT` and "Beta" with `BET`. Vera is a Member of both organizations and
   * of both projects. `TKT-1`, `TKT-2` and `BET-1` are assigned to Vera.
   */
  const world = async (tktIssues = 2) => {
    const anna = await kit.signUp({ name: 'Анна' });
    const vera = await kit.signUp({ name: 'Вера' });
    const acme = await kit.createOrganization(anna.cookie, 'Acme');
    const beta = await kit.createOrganization(anna.cookie, 'Beta');
    const projectUrl = (orgId: string, key: string) =>
      `/api/organizations/${orgId}/projects/${key}`;
    const membershipIds: Record<string, string> = {};
    for (const [org, key] of [
      [acme, 'TKT'],
      [beta, 'BET'],
    ] as const) {
      await kit.addMember(org.id, vera.email, 'member');
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
        .send({ name: key, key })
        .expect(201);
      membershipIds[key] = await kit.membershipIdOf(org.id, vera.email);
      await kit
        .send('post', `${projectUrl(org.id, key)}/members`, anna.cookie)
        .send({ membershipId: membershipIds[key], role: 'member' })
        .expect(201);
    }
    const veraUser = await kit.prisma.user.findFirstOrThrow({ where: { email: vera.email } });
    const assign = async (orgId: string, key: string, count: number) => {
      for (let n = 1; n <= count; n++) {
        await kit
          .send('post', `${projectUrl(orgId, key)}/issues`, anna.cookie)
          .send({ type: 'task', title: `${key} ${n}` })
          .expect(201);
        await kit
          .send('patch', `${projectUrl(orgId, key)}/issues/${key}-${n}`, anna.cookie)
          .send({ assigneeId: veraUser.id })
          .expect(200);
      }
    };
    await assign(acme.id, 'TKT', tktIssues);
    await assign(beta.id, 'BET', 1);
    const assigneeOf = async (orgId: string, issueKey: string) => {
      const res = await kit
        .send(
          'get',
          `${projectUrl(orgId, issueKey.split('-')[0]!)}/issues/${issueKey}`,
          anna.cookie,
        )
        .expect(200);
      return (res.body as Card).assignee?.userId ?? null;
    };
    return {
      anna,
      vera,
      acme,
      beta,
      veraUserId: veraUser.id,
      tktMembershipId: membershipIds.TKT!,
      memberUrl: (orgId: string, key: string, membershipId: string) =>
        `${projectUrl(orgId, key)}/members/${membershipId}`,
      assigneeOf,
    };
  };

  it('releases Vera from TKT-1 and TKT-2 when she is removed from TKT', async () => {
    const w = await world();

    await kit
      .send('delete', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .expect(204);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBeNull();
    expect(await w.assigneeOf(w.acme.id, 'TKT-2')).toBeNull();
    expect(await w.assigneeOf(w.beta.id, 'BET-1')).toBe(w.veraUserId);
  });

  it('releases Vera from TKT-1 when she is demoted to Viewer', async () => {
    const w = await world(1);

    await kit
      .send('patch', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .send({ role: 'viewer' })
      .expect(200);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBeNull();
  });

  it('keeps the assignment when only the scrum role of Vera changes', async () => {
    const w = await world(1);

    await kit
      .send('patch', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .send({ scrumRole: 'developer' })
      .expect(200);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBe(w.veraUserId);
  });

  it('releases Vera from TKT-1 and keeps BET-1 when she leaves "Acme"', async () => {
    const w = await world(1);

    await kit.send('post', `/api/organizations/${w.acme.id}/leave`, w.vera.cookie).expect(204);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBeNull();
    expect(await w.assigneeOf(w.beta.id, 'BET-1')).toBe(w.veraUserId);
  });
});
