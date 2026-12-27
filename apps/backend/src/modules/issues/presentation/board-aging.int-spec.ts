import type { INestApplication } from '@nestjs/common';
import { boardResponseSchema, sprintPulseResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

// 2027-01-04 is the Monday on which the sprint starts. "Acme" lives in UTC.
const MONDAY = '2027-01-04T10:00:00Z';
const TUESDAY = '2027-01-05T10:00:00Z';
const WEDNESDAY = '2027-01-06T10:00:00Z';
const THURSDAY = '2027-01-07T10:00:00Z';
const PERIOD = { startDate: '2027-01-04', endDate: '2027-01-17' };

describe('issues without movement on the board and in the Pulse (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Anna leads `TKT`, whose sprint starts on Monday with `TKT-1` to `TKT-<count>` in `todo`. */
  const world = async (count: number) => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    await kit.prisma.organization.update({ where: { id: org.id }, data: { timezone: 'UTC' } });
    const project = `/api/organizations/${org.id}/projects/TKT`;
    const send = (method: 'post' | 'put' | 'patch', url: string, at: string, body: object) =>
      kit.send(method, url, anna.cookie).set('X-Takt-Now', at).send(body);
    await send('post', `/api/organizations/${org.id}/projects`, MONDAY, {
      name: 'TKT',
      key: 'TKT',
    }).expect(201);
    const sprint = await send('post', `${project}/sprints`, MONDAY, {
      name: 'Спринт 1',
      ...PERIOD,
    }).expect(201);
    const sprintId = sprint.body.id as string;
    for (let n = 1; n <= count; n++) {
      const issue = await send('post', `${project}/issues`, MONDAY, {
        type: 'task',
        title: `Задача ${n}`,
        storyPoints: 5,
      }).expect(201);
      await send('put', `${project}/issues/${issue.body.id}/backlog-position`, MONDAY, {
        sprintId,
        afterIssueId: null,
      }).expect(204);
      await send('patch', `${project}/issues/TKT-${n}`, MONDAY, { status: 'todo' }).expect(200);
    }
    await send('post', `${project}/sprints/${sprintId}/start`, MONDAY, {
      goal: 'Цель',
      ...PERIOD,
    }).expect(200);

    const move = (ref: string, status: string, at: string) =>
      send('put', `${project}/issues/${ref}/board-status`, at, { status }).expect(204);
    const block = (ref: string, at: string) =>
      send('put', `${project}/issues/${ref}/blocker`, at, {
        reason: 'Жду доступ',
        blockingIssueId: null,
      }).expect(200);
    /** The keys of the cards that have an aging mark. */
    const markedOnBoard = async (at: string) => {
      const res = await kit
        .send('get', `${project}/board`, anna.cookie)
        .set('X-Takt-Now', at)
        .expect(200);
      const { issues } = boardResponseSchema.parse(res.body);
      return issues
        .filter((issue) => issue.aging !== null)
        .map((issue) => issue.key)
        .toSorted();
    };
    /** The issues that the reason "blockers and stale work" of the Pulse names. */
    const namedByPulse = async (at: string) => {
      const res = await kit
        .send('get', `${project}/sprints/${sprintId}/pulse`, anna.cookie)
        .set('X-Takt-Now', at)
        .expect(200);
      const { reasons } = sprintPulseResponseSchema.parse(res.body);
      const flow = reasons.find((reason) => reason.kind === 'flow');
      return flow?.issues.map(({ key, state }) => [key, state]) ?? [];
    };
    return { move, block, markedOnBoard, namedByPulse };
  };

  it('name the same issues, and a blocked issue without a mark is only blocked', async () => {
    const w = await world(4);
    await w.move('TKT-1', 'in_progress', MONDAY);
    await w.move('TKT-2', 'review', MONDAY);
    await w.move('TKT-3', 'in_progress', TUESDAY);

    expect(await w.markedOnBoard(WEDNESDAY)).toEqual([]);
    expect(await w.namedByPulse(WEDNESDAY)).toEqual([]);

    await w.move('TKT-4', 'in_progress', THURSDAY);
    await w.block('TKT-4', THURSDAY);

    expect(await w.markedOnBoard(THURSDAY)).toEqual(['TKT-1', 'TKT-2']);
    expect(await w.namedByPulse(THURSDAY)).toEqual([
      ['TKT-4', 'blocked'],
      ['TKT-1', 'stale'],
      ['TKT-2', 'stale'],
    ]);
  });

  it('name nothing before the threshold is passed', async () => {
    const w = await world(2);
    await w.move('TKT-1', 'in_progress', MONDAY);

    expect(await w.markedOnBoard(WEDNESDAY)).toEqual([]);
    expect(await w.namedByPulse(WEDNESDAY)).toEqual([]);
  });
});
