import type { INestApplication } from '@nestjs/common';
import { sentInvitationsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { JobScheduler } from '../../../jobs/job-scheduler.js';
import type { ManualJobScheduler } from '../../../jobs/testing/manual-job-scheduler.js';

const DAY = 24 * 60 * 60 * 1000;

describe('the daily job expire-invitations (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let scheduler: ManualJobScheduler;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
    scheduler = app.get(JobScheduler) as ManualJobScheduler;
  });

  afterAll(async () => {
    await app.close();
  });

  const runJob = () => scheduler.run('expire-invitations');

  /** Anna owns "Acme" with a confirmed email. */
  const anAcme = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    await kit.verifyEmail(anna.email);
    const org = await kit.createOrganization(anna.cookie);
    const url = `/api/organizations/${org.id}/invitations`;
    const invite = async (at = new Date()) => {
      const res = await kit
        .send('post', url, anna.cookie)
        .set('X-Takt-Now', at.toISOString())
        .send({ emails: [uniqueEmail('vera')], role: 'member' })
        .expect(201);
      return sentInvitationsResponseSchema.parse(res.body)[0]!;
    };
    const list = async () => {
      const res = await kit.send('get', url, anna.cookie).expect(200);
      return sentInvitationsResponseSchema.parse(res.body);
    };
    return { anna, url, invite, list };
  };
  const rowOf = (id: string) => kit.prisma.invitation.findUniqueOrThrow({ where: { id } });

  it('stores the expired status of an invitation nobody opened in 7 days', async () => {
    const acme = await anAcme();
    const vera = await acme.invite(new Date(Date.now() - 7 * DAY));
    const before = await rowOf(vera.id);

    await runJob();

    expect(await rowOf(vera.id)).toEqual({ ...before, status: 'expired' });
    expect(await acme.list()).toEqual([{ ...vera, status: 'expired' }]);
  });

  it('keeps an invitation that expires in a minute and the answered ones', async () => {
    const acme = await anAcme();
    const stored = async (status: 'pending' | 'accepted' | 'declined' | 'revoked', ms: number) => {
      const { id } = await acme.invite();
      await kit.prisma.invitation.update({
        where: { id },
        data: { status, expiresAt: new Date(Date.now() + ms) },
      });
      return id;
    };
    const ids = [
      await stored('pending', 60_000),
      await stored('accepted', -60_000),
      await stored('declined', -60_000),
      await stored('revoked', -60_000),
    ];

    await runJob();

    const statuses = await Promise.all(ids.map(async (id) => (await rowOf(id)).status));
    expect(statuses).toEqual(['pending', 'accepted', 'declined', 'revoked']);
  });

  it('keeps an invitation that was sent again after the job expired it', async () => {
    const acme = await anAcme();
    const vera = await acme.invite(new Date(Date.now() - 8 * DAY));
    await runJob();
    expect((await rowOf(vera.id)).status).toBe('expired');

    await kit.send('post', `${acme.url}/${vera.id}/resend`, acme.anna.cookie).expect(200);
    await runJob();

    const row = await rowOf(vera.id);
    expect(row.status).toBe('pending');
    expect(row.expiresAt.getTime() - row.sentAt.getTime()).toBe(7 * DAY);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  });

  it('runs on the real time after a request with a time a year ahead', async () => {
    const acme = await anAcme();
    const vera = await acme.invite();

    await kit
      .send('get', acme.url, acme.anna.cookie)
      .set('X-Takt-Now', new Date(Date.now() + 365 * DAY).toISOString())
      .expect(200);
    await runJob();

    expect((await rowOf(vera.id)).status).toBe('pending');
  });
});
