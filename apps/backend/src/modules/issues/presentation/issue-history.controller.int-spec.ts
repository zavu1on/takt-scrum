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

describe('issue history of the sprint scope (integration)', () => {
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
   * Anna is Lead of `TKT`, Vera is a Member, Igor is an implicit Viewer. "Спринт 1" holds TKT-1 and
   * TKT-2 and is started, "Спринт 2" is planned, TKT-3 stays in the backlog.
   */
  const startedWorld = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [vera, igor] = await Promise.all(['Вера', 'Игорь'].map((name) => kit.signUp({ name })));
    for (const user of [vera!, igor!]) await kit.addMember(org.id, user.email, 'member');
    const projectUrl = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    await kit
      .send('post', `${projectUrl}/members`, anna.cookie)
      .send({ membershipId: await kit.membershipIdOf(org.id, vera!.email), role: 'member' })
      .expect(201);
    const ids: string[] = [];
    for (let number = 1; number <= 3; number += 1) {
      const res = await kit
        .send('post', `${projectUrl}/issues`, anna.cookie)
        .send({ type: 'task', title: `T${number}`, storyPoints: 3 })
        .expect(201);
      ids.push(res.body.id as string);
    }
    const plan = async (name: string) =>
      (
        await kit
          .send('post', `${projectUrl}/sprints`, anna.cookie)
          .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
          .expect(201)
      ).body.id as string;
    const first = await plan('Спринт 1');
    const second = await plan('Спринт 2');
    const move = (
      cookie: string[],
      issueId: string,
      sprintId: string | null,
      afterIssueId = null,
    ) =>
      kit
        .send('put', `${projectUrl}/issues/${issueId}/backlog-position`, cookie)
        .send({ sprintId, afterIssueId });
    await move(anna.cookie, ids[1]!, first).expect(204);
    await move(anna.cookie, ids[0]!, first).expect(204);
    const start = () =>
      kit
        .send('post', `${projectUrl}/sprints/${first}/start`, anna.cookie)
        .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' });
    const history = async (cookie: string[], ref: string) =>
      issueHistoryResponseSchema.parse(
        (await kit.send('get', `${projectUrl}/issues/${ref}/history`, cookie).expect(200)).body,
      );
    return { anna, vera: vera!, igor: igor!, ids, first, second, move, start, history };
  };

  it('adds a sprintAdded entry with the sprint and the author after a move into the active sprint', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.vera.cookie, w.ids[2]!, w.first).expect(204);

    const entries = await w.history(w.anna.cookie, 'TKT-3');
    expect(entries.map((entry) => entry.kind)).toEqual(['created', 'sprintAdded']);
    expect(entries[1]).toMatchObject({
      kind: 'sprintAdded',
      sprint: { id: w.first, name: 'Спринт 1' },
      actor: { name: 'Вера' },
    });
  });

  it('adds one sprintRemoved entry after a move from the active sprint to a planned one', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.anna.cookie, w.ids[0]!, w.second).expect(204);

    const entries = await w.history(w.anna.cookie, 'TKT-1');
    expect(entries.map((entry) => entry.kind)).toEqual(['created', 'sprintRemoved']);
    expect(entries[1]).toMatchObject({
      sprint: { id: w.first, name: 'Спринт 1' },
      actor: { name: 'Анна' },
    });
  });

  it('adds no entry after a rejected move of a Viewer', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.igor.cookie, w.ids[0]!, null).expect(403);

    expect(await w.history(w.anna.cookie, 'TKT-1')).toHaveLength(1);
  });

  it('adds no entry for a move to a planned sprint and back', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.anna.cookie, w.ids[2]!, w.second).expect(204);
    await w.move(w.anna.cookie, w.ids[2]!, null).expect(204);

    expect(await w.history(w.anna.cookie, 'TKT-3')).toHaveLength(1);
  });

  it('adds no entry when a sprint starts', async () => {
    const w = await startedWorld();

    await w.start().expect(200);

    expect(await w.history(w.anna.cookie, 'TKT-1')).toHaveLength(1);
  });

  it('adds no entry when an issue is reordered inside the active sprint', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.anna.cookie, w.ids[1]!, w.first).expect(204);

    expect(await w.history(w.anna.cookie, 'TKT-2')).toHaveLength(1);
  });

  it('adds no entry when an issue is reordered in the backlog', async () => {
    const w = await startedWorld();
    await w.start().expect(200);

    await w.move(w.anna.cookie, w.ids[2]!, null).expect(204);

    expect(await w.history(w.anna.cookie, 'TKT-3')).toHaveLength(1);
  });
});
