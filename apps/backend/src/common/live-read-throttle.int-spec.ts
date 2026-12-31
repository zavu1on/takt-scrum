import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/create-test-app.js';
import { organizationTestKit } from '../../test/organization-test-helpers.js';

/** Low, so a test can use it up, and high enough for the setup, which calls each route once. */
const GLOBAL_LIMIT = 5;

describe('rate limit of the reads that live updates repeat (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let cookie: string[];
  let projectUrl: string;

  beforeAll(async () => {
    app = await createTestApp({ throttleLimit: GLOBAL_LIMIT });
    kit = organizationTestKit(app);
    // "Спринт 1" is completed, so its retro and replay are open.
    ({ cookie } = await kit.signUp({ name: 'Анна' }));
    const org = await kit.createOrganization(cookie);
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, cookie)
      .send({ name: 'Takt', key: 'TKT' })
      .expect(201);
    projectUrl = `/api/organizations/${org.id}/projects/TKT`;
    const issue = await kit
      .send('post', `${projectUrl}/issues`, cookie)
      .send({ type: 'task', title: 'Задача' })
      .expect(201);
    const sprint = await kit
      .send('post', `${projectUrl}/sprints`, cookie)
      .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(201);
    const sprintId = (sprint.body as { id: string }).id;
    await kit
      .send(
        'put',
        `${projectUrl}/issues/${(issue.body as { id: string }).id}/backlog-position`,
        cookie,
      )
      .send({ sprintId, afterIssueId: null })
      .expect(204);
    await kit
      .send('post', `${projectUrl}/sprints/${sprintId}/start`, cookie)
      .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(200);
    await kit
      .send('post', `${projectUrl}/sprints/${sprintId}/complete`, cookie)
      .send({ openIssuesTo: 'backlog' })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  const read = (path: string) => kit.send('get', `${projectUrl}${path}`, cookie);

  /** @returns the statuses of one request more than the global limit allows */
  const readPastGlobalLimit = async (path: string) => {
    const statuses: number[] = [];
    for (let n = 0; n <= GLOBAL_LIMIT; n++) statuses.push((await read(path)).status);
    return statuses;
  };

  it('keeps answering the board after the global limit is used up, up to 600 a minute', async () => {
    expect(await readPastGlobalLimit('/board')).toEqual([200, 200, 200, 200, 200, 200]);
    expect((await read('/board')).headers['x-ratelimit-limit']).toBe('600');
  });

  it('keeps answering the retro, while its replay stays under the global limit', async () => {
    const retro = '/sprints/1/retro';

    expect(await readPastGlobalLimit(retro)).toEqual([200, 200, 200, 200, 200, 200]);
    expect((await read(retro)).headers['x-ratelimit-limit']).toBe('600');
    expect(await readPastGlobalLimit(`${retro}/replay`)).toEqual([200, 200, 200, 200, 200, 429]);
  });
});
