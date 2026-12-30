import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, labelSchema, labelsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const errorOf = (body: unknown) => apiErrorSchema.parse(body);

describe('labels (integration)', () => {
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
   * "Acme" with the Owner Anna, who created `TKT` and `WEB`. Vera is a Member of "Acme" outside
   * the projects, Gleb is a Member of `TKT`, Dina is a Viewer of `TKT`.
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [vera, gleb, dina] = await Promise.all([
      kit.signUp({ name: 'Вера' }),
      kit.signUp({ name: 'Глеб' }),
      kit.signUp({ name: 'Дина' }),
    ]);
    for (const user of [vera, gleb, dina]) await kit.addMember(org.id, user.email, 'member');
    for (const key of ['TKT', 'WEB']) {
      await kit
        .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
        .send({ name: key, key })
        .expect(201);
    }
    const addMember = async (email: string, role: 'member' | 'viewer') =>
      kit
        .send('post', `/api/organizations/${org.id}/projects/TKT/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, email), role })
        .expect(201);
    await addMember(gleb.email, 'member');
    await addMember(dina.email, 'viewer');
    const url = (key = 'TKT', orgId = org.id) =>
      `/api/organizations/${orgId}/projects/${key}/labels`;
    const list = (cookie: string[], key = 'TKT') => kit.send('get', url(key), cookie);
    const create = (cookie: string[], body: object, key = 'TKT') =>
      kit.send('post', url(key), cookie).send(body);
    return { org, anna, vera, gleb, dina, list, create };
  };

  it('lists no labels for a new project', async () => {
    const w = await world();

    const res = await w.list(w.anna.cookie).expect(200);

    expect(labelsResponseSchema.parse(res.body)).toEqual([]);
  });

  it('creates a label with a trimmed name and the first color', async () => {
    const w = await world();

    const res = await w.create(w.anna.cookie, { name: '  backend  ' }).expect(201);

    expect(labelSchema.parse(res.body)).toMatchObject({ name: 'backend', color: 'violet' });
    const listed = await w.list(w.anna.cookie).expect(200);
    expect(listed.body).toEqual([res.body]);
  });

  it('answers 409 LABEL_NAME_TAKEN for the same name without regard to case', async () => {
    const w = await world();
    await w.create(w.anna.cookie, { name: 'Backend' }).expect(201);

    const res = await w.create(w.anna.cookie, { name: 'backend' }).expect(409);

    expect(errorOf(res.body).code).toBe('LABEL_NAME_TAKEN');
  });

  it('lets another project have a label with the same name', async () => {
    const w = await world();
    await w.create(w.anna.cookie, { name: 'backend' }).expect(201);

    const res = await w.create(w.anna.cookie, { name: 'backend' }, 'WEB').expect(201);

    expect(res.body.color).toBe('violet');
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a name of 31 characters', { name: 'я'.repeat(31) }],
  ])('answers 400 for %s', async (_name, body) => {
    const w = await world();

    await w.create(w.anna.cookie, body).expect(400);

    expect((await w.list(w.anna.cookie)).body).toEqual([]);
  });

  it('lets a Member of the project create a label', async () => {
    const w = await world();

    const res = await w.create(w.gleb.cookie, { name: 'ux' }).expect(201);

    expect(res.body.name).toBe('ux');
  });

  it('answers 403 FORBIDDEN_PROJECT_ROLE for an explicit Viewer and creates nothing', async () => {
    const w = await world();

    const res = await w.create(w.dina.cookie, { name: 'ux' }).expect(403);

    expect(errorOf(res.body).code).toBe('FORBIDDEN_PROJECT_ROLE');
    expect((await w.list(w.anna.cookie)).body).toEqual([]);
  });

  it('lets an implicit Viewer read the labels', async () => {
    const w = await world();
    await w.create(w.anna.cookie, { name: 'ux' }).expect(201);

    const res = await w.list(w.vera.cookie).expect(200);

    expect(res.body).toHaveLength(1);
  });

  it('answers 404 PROJECT_NOT_FOUND for the project of another organization', async () => {
    const w = await world();
    const bob = await kit.signUp({ name: 'Боб' });
    const beta = await kit.createOrganization(bob.cookie, 'Beta');
    await kit
      .send('post', `/api/organizations/${beta.id}/projects`, bob.cookie)
      .send({ name: 'Bet', key: 'BET' })
      .expect(201);

    const read = await w.list(w.anna.cookie, 'BET').expect(404);
    const write = await w.create(w.anna.cookie, { name: 'x' }, 'BET').expect(404);

    expect(errorOf(read.body).code).toBe('PROJECT_NOT_FOUND');
    expect(errorOf(write.body).code).toBe('PROJECT_NOT_FOUND');
  });

  it.each([
    ['NUL', 'а\u0000б'],
    ['a lone surrogate', 'а\ud800б'],
  ])('answers 400 for %s in the name and creates nothing', async (_title, name) => {
    const w = await world();

    await w.create(w.anna.cookie, { name }).expect(400);

    expect((await w.list(w.anna.cookie)).body).toEqual([]);
    await w.create(w.anna.cookie, { name: 'аб' }).expect(201);
  });
});
