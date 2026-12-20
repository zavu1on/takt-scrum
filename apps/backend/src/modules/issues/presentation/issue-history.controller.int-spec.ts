import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, issueHistoryResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

describe('issue history (integration)', () => {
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
   * "Acme" with Owner Anna, Lead of `TKT` with the issue TKT-1. Vera and Gleb are Members of
   * `TKT`, Igor is a Member of "Acme" outside the project (an implicit Viewer).
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [vera, gleb, igor] = await Promise.all(
      ['Вера', 'Глеб', 'Игорь'].map((name) => kit.signUp({ name })),
    );
    for (const user of [vera!, gleb!, igor!]) await kit.addMember(org.id, user.email, 'member');
    const projectUrl = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    for (const user of [vera!, gleb!]) {
      await kit
        .send('post', `${projectUrl}/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, user.email), role: 'member' })
        .expect(201);
    }
    await kit
      .send('post', `${projectUrl}/issues`, anna.cookie)
      .send({ type: 'task', title: 'Настроить CI' })
      .expect(201);
    const userId = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    const patch = (cookie: string[], body: object) =>
      kit.send('patch', `${projectUrl}/issues/TKT-1`, cookie).send(body).expect(200);
    const history = (cookie: string[], ref = 'TKT-1') =>
      kit.send('get', `${projectUrl}/issues/${ref}/history`, cookie);
    return { org, anna, vera: vera!, gleb: gleb!, igor: igor!, userId, patch, history };
  };

  it('lists the entries from the oldest to the newest with the author and the changes', async () => {
    const w = await world();
    const veraId = await w.userId(w.vera.email);
    await w.patch(w.anna.cookie, { priority: 'high', title: 'Другое' });
    await w.patch(w.anna.cookie, { assigneeId: veraId });

    const res = await w.history(w.anna.cookie).expect(200);

    const entries = issueHistoryResponseSchema.parse(res.body);
    expect(
      entries.map((entry) => (entry.kind === 'updated' ? entry.change.field : entry.kind)),
    ).toEqual(['created', 'title', 'priority', 'assignee']);
    expect(entries[0]?.actor).toMatchObject({ name: 'Анна', formerMember: false });
    const last = entries[3];
    expect(last?.kind === 'updated' && last.change).toEqual({
      field: 'assignee',
      from: null,
      to: { userId: veraId, name: 'Вера', avatarUrl: null },
    });
  });

  it('lets an implicit Viewer read the history', async () => {
    const w = await world();

    const res = await w.history(w.igor.cookie).expect(200);

    expect(issueHistoryResponseSchema.parse(res.body)).toHaveLength(1);
  });

  it('answers 404 ISSUE_NOT_FOUND for an issue that does not exist', async () => {
    const w = await world();

    const res = await w.history(w.anna.cookie, 'TKT-99').expect(404);

    expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
  });

  it('keeps the entry of an author who was removed from the organization and marks them', async () => {
    const w = await world();
    await w.patch(w.vera.cookie, { priority: 'low' });
    await kit
      .send(
        'delete',
        `/api/organizations/${w.org.id}/members/${await kit.membershipIdOf(w.org.id, w.vera.email)}`,
        w.anna.cookie,
      )
      .expect(204);

    const res = await w.history(w.anna.cookie).expect(200);

    const entries = issueHistoryResponseSchema.parse(res.body);
    expect(entries[1]?.actor).toMatchObject({ name: 'Вера', formerMember: true });
  });

  it('shows no author for an entry of a user who deleted the account', async () => {
    const w = await world();
    await w.patch(w.gleb.cookie, { priority: 'low' });
    await kit.send('delete', '/api/me', w.gleb.cookie).send({ password: PASSWORD }).expect(204);

    const res = await w.history(w.anna.cookie).expect(200);

    const entries = issueHistoryResponseSchema.parse(res.body);
    expect(entries).toHaveLength(2);
    expect(entries[1]?.actor).toBeNull();
  });
});
