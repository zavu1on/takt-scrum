import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  issueHistoryResponseSchema,
  sentInvitationsResponseSchema,
  sprintDefaultsResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, PASSWORD, uniqueEmail } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/create-test-app.js';
import { organizationTestKit } from '../../test/organization-test-helpers.js';

const HEADER = 'X-Takt-Now';

/** "Acme" with the Owner Anna and her project `TKT` without sprints. */
async function aWorld(app: INestApplication) {
  const kit = organizationTestKit(app);
  const anna = await kit.signUp({ name: 'Анна' });
  const org = await kit.createOrganization(anna.cookie);
  const orgUrl = `/api/organizations/${org.id}`;
  await kit
    .send('post', `${orgUrl}/projects`, anna.cookie)
    .send({ name: 'TKT', key: 'TKT' })
    .expect(201);
  const projectUrl = `${orgUrl}/projects/TKT`;
  /** Sprint defaults, asked at the time `now` or without the header. */
  const defaults = (now?: string) => {
    const call = kit.send('get', `${projectUrl}/sprints/defaults`, anna.cookie);
    return now === undefined ? call : call.set(HEADER, now);
  };
  const startDateAt = async (now?: string) =>
    sprintDefaultsResponseSchema.parse((await defaults(now).expect(200)).body).startDate;
  return { kit, anna, org, orgUrl, projectUrl, defaults, startDateAt };
}

describe('time of a request (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
  });

  afterAll(async () => {
    await app.close();
  });

  it('counts the day of the given time in the timezone of the organization', async () => {
    const w = await aWorld(app);
    await w.kit.prisma.organization.update({
      where: { id: w.org.id },
      data: { timezone: 'Asia/Tokyo' },
    });

    expect(await w.startDateAt('2027-01-04T16:00:00Z')).toBe('2027-01-05');
  });

  it('dates the invitation, the history and the sprint defaults by the same given time', async () => {
    const w = await aWorld(app);
    await w.kit.verifyEmail(w.anna.email);
    await w.kit
      .send('post', `${w.projectUrl}/issues`, w.anna.cookie)
      .send({ type: 'task', title: 'Настроить CI' })
      .expect(201);
    const now = '2027-01-04T09:00:00Z';

    const invited = await w.kit
      .send('post', `${w.orgUrl}/invitations`, w.anna.cookie)
      .set(HEADER, now)
      .send({ emails: [uniqueEmail('vera')], role: 'member' })
      .expect(201);
    await w.kit
      .send('patch', `${w.projectUrl}/issues/TKT-1`, w.anna.cookie)
      .set(HEADER, now)
      .send({ status: 'done' })
      .expect(200);
    const history = await w.kit
      .send('get', `${w.projectUrl}/issues/TKT-1/history`, w.anna.cookie)
      .set(HEADER, now)
      .expect(200);

    const [invitation] = sentInvitationsResponseSchema.parse(invited.body);
    expect(invitation?.expiresAt).toBe('2027-01-11T09:00:00.000Z');
    const statusChange = issueHistoryResponseSchema
      .parse(history.body)
      .find((entry) => entry.kind === 'updated' && entry.change.field === 'status');
    expect(statusChange?.createdAt).toBe('2027-01-04T09:00:00.000Z');
    expect(await w.startDateAt(now)).toBe('2027-01-04');
  });

  it('signs in with a given time and counts the session lifetime from the real time', async () => {
    const w = await aWorld(app);

    await request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .set(HEADER, '2099-01-04T09:00:00Z')
      .send({ email: w.anna.email, password: PASSWORD })
      .expect(200);

    const session = await w.kit.prisma.session.findFirstOrThrow({
      where: { user: { email: w.anna.email } },
      orderBy: { createdAt: 'desc' },
    });
    expect(session.expiresAt.getUTCFullYear()).toBeLessThan(2099);
  });

  it('gives each of two concurrent requests its own time', async () => {
    const w = await aWorld(app);

    const [january, march] = await Promise.all([
      w.startDateAt('2099-01-04T09:00:00Z'),
      w.startDateAt('2099-03-01T09:00:00Z'),
    ]);

    expect(january).toBe('2099-01-04');
    expect(march).toBe('2099-03-01');
  });

  it('uses the real time for a request without the header after a request with it', async () => {
    const w = await aWorld(app);
    expect(await w.startDateAt('2099-01-04T09:00:00Z')).toBe('2099-01-04');

    expect(await w.startDateAt()).not.toBe('2099-01-04');
  });

  it('answers 400 for a time without a timezone and creates no sprint', async () => {
    const w = await aWorld(app);

    await w.kit
      .send('post', `${w.projectUrl}/sprints`, w.anna.cookie)
      .set(HEADER, '2027-01-04T09:00:00')
      .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(400);

    expect(await w.kit.prisma.sprint.count({ where: { organizationId: w.org.id } })).toBe(0);
  });

  it('answers 400 for a value that is not a moment of time', async () => {
    const w = await aWorld(app);

    const res = await w.defaults('tomorrow').expect(400);

    expect(apiErrorSchema.parse(res.body).statusCode).toBe(400);
  });
});

describe.each([
  ['by default', {}],
  ['in production', { nodeEnv: 'production' as const }],
])('the header of the request time %s (integration)', (_name, options) => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp(options);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is ignored', async () => {
    const w = await aWorld(app);

    expect(await w.startDateAt('2099-01-04T09:00:00Z')).not.toBe('2099-01-04');
  });
});
