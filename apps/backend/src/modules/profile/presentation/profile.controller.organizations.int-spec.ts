import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  deletionSoleOwnerDetailsSchema,
  membersResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, PASSWORD, uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { MailQueue } from '../../../mail/application/ports/mail-queue.js';
import type { InvitationMessage } from '../../../mail/domain/mail-message.js';
import type { RecordingMailQueue } from '../../../mail/testing/recording-mail-queue.js';
import { organizationTestKit } from '../../organizations/presentation/organization-test-helpers.js';

describe('DELETE /api/me with organizations (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const remove = (cookie: string[]) =>
    request(app.getHttpServer())
      .delete('/api/me')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ password: PASSWORD });
  const userOf = (email: string) => kit.prisma.user.findFirstOrThrow({ where: { email } });

  describe('an Owner among other members', () => {
    it('is refused with the organization, and the account, sessions and membership stay', async () => {
      const anna = await kit.signUp({ name: 'Анна' });
      const org = await kit.createOrganization(anna.cookie, 'Acme');
      const boris = await kit.signUp({ name: 'Борис' });
      await kit.addMember(org.id, boris.email, 'member');

      const res = await remove(anna.cookie).expect(409);

      const body = apiErrorSchema.parse(res.body);
      expect(body.code).toBe('DELETION_SOLE_OWNER');
      expect(deletionSoleOwnerDetailsSchema.parse(body.details)).toEqual({
        organizations: [{ name: 'Acme', slug: org.slug }],
      });
      const user = await userOf(anna.email);
      expect(user.deletedAt).toBeNull();
      expect(await kit.prisma.session.count({ where: { userId: user.id } })).toBeGreaterThan(0);
      const membership = await kit.prisma.membership.findFirstOrThrow({
        where: { organizationId: org.id, userId: user.id },
      });
      expect(membership.status).toBe('active');
    });

    it('can delete the account after transferring the ownership', async () => {
      const anna = await kit.signUp({ name: 'Анна' });
      const org = await kit.createOrganization(anna.cookie, 'Acme');
      const boris = await kit.signUp({ name: 'Борис' });
      await kit.addMember(org.id, boris.email, 'member');
      await kit
        .send('post', `/api/organizations/${org.id}/ownership-transfer`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, boris.email) })
        .expect(200);

      await remove(anna.cookie).expect(204);

      expect((await userOf(anna.email)).deletedAt).not.toBeNull();
    });
  });

  it('marks an organization deleted when the user is its only member and keeps its slug taken', async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const solo = await kit.createOrganization(anna.cookie, 'Solo');

    await remove(anna.cookie).expect(204);

    const row = await kit.prisma.organization.findUniqueOrThrow({ where: { id: solo.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.slug).toBe(solo.slug);
    const other = await kit.signUp();
    await kit
      .send('post', '/api/organizations', other.cookie)
      .send({ name: 'Again', slug: solo.slug })
      .expect(409);
  });

  it('removes the user from the member list of the organizations of others', async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie, 'Acme');
    const vera = await kit.signUp({ name: 'Вера' });
    await kit.addMember(org.id, vera.email, 'member');

    await remove(vera.cookie).expect(204);

    const res = await kit
      .send('get', `/api/organizations/${org.id}/members`, anna.cookie)
      .expect(200);
    const emails = membersResponseSchema.parse(res.body).map((member) => member.email);
    expect(emails).toEqual([anna.email]);
  });

  it('keeps an invitation of a deleted Admin valid', async () => {
    const queue = app.get(MailQueue) as RecordingMailQueue;
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie, 'Acme');
    const boris = await kit.signUp({ name: 'Борис' });
    await kit.verifyEmail(boris.email);
    await kit.addMember(org.id, boris.email, 'admin');
    const gleb = uniqueEmail('gleb');
    await kit
      .send('post', `/api/organizations/${org.id}/invitations`, boris.cookie)
      .send({ emails: [gleb], role: 'member' })
      .expect(201);
    const token = (queue.lastTo(gleb) as InvitationMessage).url.split('/invite/')[1]!;
    await remove(boris.cookie).expect(204);
    const glebSession = await kit.signUp({ email: gleb });

    await kit.send('post', `/api/invitations/${token}/accept`, glebSession.cookie).expect(200);

    expect(await kit.membershipIdOf(org.id, gleb)).toBeDefined();
  });
});
