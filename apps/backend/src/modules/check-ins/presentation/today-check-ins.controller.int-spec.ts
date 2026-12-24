import type { INestApplication } from '@nestjs/common';
import { todayCheckInsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

// 2027-01-10 is a Sunday and 2027-01-11 is a Monday. "Acme" lives in Europe/Moscow (UTC+3).
const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';

describe('GET /api/organizations/:orgId/check-ins/today (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Acme" with Anna (Owner, Lead of `TKT` and `WEB`), Boris (Member of `TKT`) and Vera (Admin
   * outside the projects). `TKT` and `WEB` have active sprints, `OPS` has a planned one.
   */
  const world = async () => {
    const [anna, boris, vera] = await Promise.all([
      kit.signUp({ name: 'Анна' }),
      kit.signUp({ name: 'Борис' }),
      kit.signUp({ name: 'Вера' }),
    ]);
    const org = await kit.createOrganization(anna.cookie);
    await kit.addMember(org.id, boris.email, 'member');
    await kit.addMember(org.id, vera.email, 'admin');
    const projects = `/api/organizations/${org.id}/projects`;
    const sprintIds: Record<string, string> = {};
    for (const key of ['TKT', 'WEB', 'OPS']) {
      await kit.send('post', projects, anna.cookie).send({ name: key, key }).expect(201);
      const res = await kit
        .send('post', `${projects}/${key}/sprints`, anna.cookie)
        .send({ name: 'Спринт', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      sprintIds[key] = res.body.id as string;
      if (key !== 'OPS') {
        await kit.prisma.sprint.update({
          where: { id: sprintIds[key] },
          data: { status: 'active' },
        });
      }
    }
    await kit
      .send('post', `${projects}/TKT/members`, anna.cookie)
      .send({
        membershipId: await kit.membershipIdOf(org.id, boris.email),
        role: 'member',
        scrumRole: 'developer',
      })
      .expect(201);

    const send = (cookie: string[], key: string) =>
      kit
        .send('post', `${projects}/${key}/sprints/${sprintIds[key]}/check-ins`, cookie)
        .set('X-Takt-Now', MONDAY)
        .send({ doneText: 'Сделал', planText: 'Сделаю', blockersText: null, confidence: 4 })
        .expect(201);
    const today = async (cookie: string[], at = MONDAY) => {
      const res = await kit
        .send('get', `/api/organizations/${org.id}/check-ins/today`, cookie)
        .set('X-Takt-Now', at)
        .expect(200);
      const { sprints } = todayCheckInsResponseSchema.parse(res.body);
      return sprints.toSorted((a, b) => a.sprintId.localeCompare(b.sprintId));
    };
    /** The expected entries, sorted by id like the answer of `today`. */
    const entries = (states: Record<string, 'available' | 'sent'>) =>
      Object.entries(states)
        .map(([key, state]) => ({ sprintId: sprintIds[key]!, state }))
        .toSorted((a, b) => a.sprintId.localeCompare(b.sprintId));
    return { anna, boris, vera, send, today, entries };
  };

  it('marks the sprint with a check-in of today as sent and the other one as available', async () => {
    const w = await world();
    await w.send(w.anna.cookie, 'TKT');

    expect(await w.today(w.anna.cookie)).toEqual(w.entries({ TKT: 'sent', WEB: 'available' }));
  });

  it('leaves out a project where the user may not check in', async () => {
    const w = await world();

    expect(await w.today(w.boris.cookie)).toEqual(w.entries({ TKT: 'available' }));
  });

  it('covers every project for an Admin outside the projects', async () => {
    const w = await world();

    expect(await w.today(w.vera.cookie)).toEqual(w.entries({ TKT: 'available', WEB: 'available' }));
  });

  it('answers 200 with an empty list on Sunday', async () => {
    const w = await world();

    expect(await w.today(w.anna.cookie, SUNDAY)).toEqual([]);
  });
});
