import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, issueSearchResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

describe('issue search (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with Owner Anna, projects `TKT` and `WEB` with issues, and Gleb, a Member outside both. */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const gleb = await kit.signUp({ name: 'Глеб' });
    await kit.addMember(org.id, gleb.email, 'member');
    for (const [key, name] of [
      ['TKT', 'Тикеты'],
      ['WEB', 'Сайт'],
    ] as const) {
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
        .send({ name, key })
        .expect(201);
      await kit
        .send('post', `/api/organizations/${org.id}/projects/${key}/issues`, anna.cookie)
        .send({ type: key === 'TKT' ? 'bug' : 'task', title: `Вход в ${name}` })
        .expect(201);
    }
    const search = (cookie: string[], q: string) =>
      kit.send('get', `/api/organizations/${org.id}/issues/search`, cookie).query({ q });
    return { org, anna, gleb, search };
  };

  it('finds issues of both projects with the key, type, title and project', async () => {
    const w = await world();

    const res = await w.search(w.anna.cookie, 'вход').expect(200);

    const hits = issueSearchResponseSchema.parse(res.body);
    expect(hits.map((hit) => hit.key).sort()).toEqual(['TKT-1', 'WEB-1']);
    expect(hits.find((hit) => hit.key === 'TKT-1')).toMatchObject({
      type: 'bug',
      title: 'Вход в Тикеты',
      project: { key: 'TKT', name: 'Тикеты' },
    });
  });

  it('finds TKT-1 for a member of the organization who is not in the project', async () => {
    const w = await world();

    const res = await w.search(w.gleb.cookie, 'tkt-1').expect(200);

    expect(issueSearchResponseSchema.parse(res.body).map((hit) => hit.key)).toEqual(['TKT-1']);
  });

  it.each([
    ['only spaces', '   '],
    ['256 characters', 'а'.repeat(256)],
  ])('answers 400 for a text of %s', async (_name, q) => {
    const w = await world();

    const res = await w.search(w.anna.cookie, q).expect(400);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(400);
  });

  it('answers 400 for NUL in the text', async () => {
    const w = await world();

    const res = await w.search(w.anna.cookie, 'a\u0000b').expect(400);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(400);
    await w.search(w.anna.cookie, 'ab').expect(200);
  });
});
