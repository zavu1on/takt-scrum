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
    const annaUser = await kit.prisma.user.findFirstOrThrow({ where: { email: anna.email } });
    /** The rows of an issue that clear the assignee. */
    const releaseRows = async (orgId: string, issueKey: string) => {
      const [key, number] = issueKey.split('-');
      const issue = await kit.prisma.issue.findFirstOrThrow({
        where: { organizationId: orgId, project: { key }, number: Number(number) },
      });
      const rows = await kit.prisma.activityEvent.findMany({ where: { issueId: issue.id } });
      return rows.filter((row) => {
        const payload = row.payload as { field?: string; to?: unknown };
        return payload.field === 'assignee' && payload.to === null;
      });
    };
    return {
      annaUserId: annaUser.id,
      releaseRows,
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
    for (const key of ['TKT-1', 'TKT-2']) {
      const rows = await w.releaseRows(w.acme.id, key);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: w.annaUserId,
        payload: { field: 'assignee', from: w.veraUserId, to: null },
      });
    }
    expect(await w.releaseRows(w.beta.id, 'BET-1')).toEqual([]);
  });

  it('releases Vera from TKT-1 when she is demoted to Viewer', async () => {
    const w = await world(1);

    await kit
      .send('patch', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .send({ role: 'viewer' })
      .expect(200);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBeNull();
    const rows = await w.releaseRows(w.acme.id, 'TKT-1');
    expect(rows.map((row) => row.actorId)).toEqual([w.annaUserId]);
  });

  it('keeps the assignment when only the scrum role of Vera changes', async () => {
    const w = await world(1);

    await kit
      .send('patch', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .send({ scrumRole: 'developer' })
      .expect(200);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBe(w.veraUserId);
    expect(await w.releaseRows(w.acme.id, 'TKT-1')).toEqual([]);
  });

  it('releases Vera from TKT-1 and keeps BET-1 when she leaves "Acme"', async () => {
    const w = await world(1);

    await kit.send('post', `/api/organizations/${w.acme.id}/leave`, w.vera.cookie).expect(204);

    expect(await w.assigneeOf(w.acme.id, 'TKT-1')).toBeNull();
    expect(await w.assigneeOf(w.beta.id, 'BET-1')).toBe(w.veraUserId);
    const rows = await w.releaseRows(w.acme.id, 'TKT-1');
    expect(rows.map((row) => row.actorId)).toEqual([w.veraUserId]);
    expect(await w.releaseRows(w.beta.id, 'BET-1')).toEqual([]);
  });

  it('writes no row for TKT-3 assigned to Dina when Vera is removed from TKT', async () => {
    const w = await world(2);
    const dina = await kit.signUp({ name: 'Дина' });
    await kit.addMember(w.acme.id, dina.email, 'member');
    await kit
      .send('post', w.memberUrl(w.acme.id, 'TKT', '').replace(/\/$/, ''), w.anna.cookie)
      .send({ membershipId: await kit.membershipIdOf(w.acme.id, dina.email), role: 'member' })
      .expect(201);
    const dinaUser = await kit.prisma.user.findFirstOrThrow({ where: { email: dina.email } });
    const tkt = `/api/organizations/${w.acme.id}/projects/TKT/issues`;
    await kit.send('post', tkt, w.anna.cookie).send({ type: 'task', title: 'TKT 3' }).expect(201);
    await kit
      .send('patch', `${tkt}/TKT-3`, w.anna.cookie)
      .send({ assigneeId: dinaUser.id })
      .expect(200);

    await kit
      .send('delete', w.memberUrl(w.acme.id, 'TKT', w.tktMembershipId), w.anna.cookie)
      .expect(204);

    expect(await w.assigneeOf(w.acme.id, 'TKT-3')).toBe(dinaUser.id);
    expect(await w.releaseRows(w.acme.id, 'TKT-3')).toEqual([]);
    expect(await w.releaseRows(w.acme.id, 'TKT-1')).toHaveLength(1);
  });
});
