import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  invitationPreviewResponseSchema,
  organizationResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { MailQueue } from '../../../mail/application/ports/mail-queue.js';
import type { InvitationMessage } from '../../../mail/domain/mail-message.js';
import type { RecordingMailQueue } from '../../../mail/testing/recording-mail-queue.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const DAY = 24 * 60 * 60 * 1000;

describe('invitation links (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let queue: RecordingMailQueue;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
    queue = app.get(MailQueue) as RecordingMailQueue;
  });

  afterAll(async () => {
    await app.close();
  });

  const tokenOf = (message: unknown) => (message as InvitationMessage).url.split('/invite/')[1]!;
  const guest = (method: 'get' | 'post', url: string) =>
    request(app.getHttpServer())[method](url).set('Origin', ORIGIN);
  const error = (body: unknown) => apiErrorSchema.parse(body);

  /** Anna owns "Acme" and invites the address. Returns the token from the mail. */
  const anInvitation = async (email: string, role = 'member') => {
    const anna = await kit.signUp({ name: 'Анна' });
    await kit.verifyEmail(anna.email);
    const org = await kit.createOrganization(anna.cookie);
    const res = await kit
      .send('post', `/api/organizations/${org.id}/invitations`, anna.cookie)
      .send({ emails: [email], role })
      .expect(201);
    const invitationId = (res.body as { id: string }[])[0]!.id;
    return { anna, org, invitationId, token: tokenOf(queue.lastTo(email.toLowerCase())) };
  };
  const statusOf = async (id: string) =>
    (await kit.prisma.invitation.findUniqueOrThrow({ where: { id } })).status;

  describe('GET /api/invitations', () => {
    it('shows an invitation to a guest and tells that no account exists', async () => {
      const email = uniqueEmail('vera');
      const { token } = await anInvitation(email);

      const res = await guest('get', `/api/invitations?token=${token}`).expect(200);

      expect(invitationPreviewResponseSchema.parse(res.body)).toMatchObject({
        organizationName: 'Acme',
        invitedByName: 'Анна',
        email,
        role: 'member',
        status: 'pending',
        accountExists: false,
      });
    });

    it('tells that an account exists', async () => {
      const email = uniqueEmail('vera');
      const { token } = await anInvitation(email);
      await kit.signUp({ email });

      const res = await guest('get', `/api/invitations?token=${token}`).expect(200);

      expect(invitationPreviewResponseSchema.parse(res.body).accountExists).toBe(true);
    });

    it('answers 404 INVITATION_NOT_FOUND for a random token', async () => {
      const res = await guest('get', '/api/invitations?token=nope').expect(404);

      expect(error(res.body).code).toBe('INVITATION_NOT_FOUND');
    });

    it('answers 404 for the old token after the invitation is sent again, and the new one works', async () => {
      const email = uniqueEmail('vera');
      const { anna, org, invitationId, token: oldToken } = await anInvitation(email);
      queue.clear();

      await kit
        .send(
          'post',
          `/api/organizations/${org.id}/invitations/${invitationId}/resend`,
          anna.cookie,
        )
        .expect(200);

      const stale = await guest('get', `/api/invitations?token=${oldToken}`).expect(404);
      expect(error(stale.body).code).toBe('INVITATION_NOT_FOUND');
      const newToken = tokenOf(queue.lastTo(email.toLowerCase()));
      await guest('get', `/api/invitations?token=${newToken}`).expect(200);
    });

    it('answers 400 without a token or with an empty one', async () => {
      expect((await guest('get', '/api/invitations')).status).toBe(400);
      expect((await guest('get', '/api/invitations?token=')).status).toBe(400);
    });
  });

  describe('POST /api/invitations/:token/accept', () => {
    it('adds the invitee as a Member and marks the invitation accepted', async () => {
      const email = uniqueEmail('vera');
      const { token, org, invitationId } = await anInvitation(email);
      const vera = await kit.signUp({ email });

      const res = await kit
        .send('post', `/api/invitations/${token}/accept`, vera.cookie)
        .expect(200);

      expect(organizationResponseSchema.parse(res.body)).toMatchObject({
        id: org.id,
        name: 'Acme',
        role: 'member',
      });
      expect(await statusOf(invitationId)).toBe('accepted');
      expect(await kit.membershipIdOf(org.id, email)).toBeDefined();
    });

    it('answers 403 INVITATION_EMAIL_MISMATCH for another account and creates no membership', async () => {
      const { token, org, invitationId } = await anInvitation(uniqueEmail('vera'));
      const gleb = await kit.signUp();

      const res = await kit
        .send('post', `/api/invitations/${token}/accept`, gleb.cookie)
        .expect(403);

      expect(error(res.body).code).toBe('INVITATION_EMAIL_MISMATCH');
      expect(await kit.prisma.membership.count({ where: { organizationId: org.id } })).toBe(1);
      expect(await statusOf(invitationId)).toBe('pending');
    });

    it('answers 409 INVITATION_NOT_PENDING for an accepted, declined or revoked invitation', async () => {
      const email = uniqueEmail('vera');
      const accepted = await anInvitation(email);
      const vera = await kit.signUp({ email });
      await kit.send('post', `/api/invitations/${accepted.token}/accept`, vera.cookie).expect(200);
      const again = await kit
        .send('post', `/api/invitations/${accepted.token}/accept`, vera.cookie)
        .expect(409);
      expect(error(again.body).code).toBe('INVITATION_NOT_PENDING');

      const declinedEmail = uniqueEmail('vera');
      const declined = await anInvitation(declinedEmail);
      const dina = await kit.signUp({ email: declinedEmail });
      await kit.send('post', `/api/invitations/${declined.token}/decline`, dina.cookie).expect(204);
      await kit.send('post', `/api/invitations/${declined.token}/accept`, dina.cookie).expect(409);

      const revokedEmail = uniqueEmail('vera');
      const revoked = await anInvitation(revokedEmail);
      const rita = await kit.signUp({ email: revokedEmail });
      await kit
        .send(
          'post',
          `/api/organizations/${revoked.org.id}/invitations/${revoked.invitationId}/revoke`,
          revoked.anna.cookie,
        )
        .expect(200);
      const res = await kit
        .send('post', `/api/invitations/${revoked.token}/accept`, rita.cookie)
        .expect(409);
      expect(error(res.body).code).toBe('INVITATION_NOT_PENDING');
    });

    it('answers 410 INVITATION_EXPIRED after the term is over', async () => {
      const email = uniqueEmail('vera');
      const { token, invitationId } = await anInvitation(email);
      const vera = await kit.signUp({ email });
      await kit.prisma.invitation.update({
        where: { id: invitationId },
        data: { expiresAt: new Date(Date.now() - DAY) },
      });

      const res = await kit
        .send('post', `/api/invitations/${token}/accept`, vera.cookie)
        .expect(410);

      expect(error(res.body).code).toBe('INVITATION_EXPIRED');
    });

    it('answers 401 without a session, for accept and decline', async () => {
      const { token } = await anInvitation(uniqueEmail('vera'));

      expect((await guest('post', `/api/invitations/${token}/accept`)).status).toBe(401);
      expect((await guest('post', `/api/invitations/${token}/decline`)).status).toBe(401);
    });

    it('restores a removed membership with the new role and keeps one row', async () => {
      const email = uniqueEmail('vera');
      const first = await anInvitation(email);
      const vera = await kit.signUp({ email });
      await kit.send('post', `/api/invitations/${first.token}/accept`, vera.cookie).expect(200);
      const membershipId = await kit.membershipIdOf(first.org.id, email);
      await kit
        .send(
          'delete',
          `/api/organizations/${first.org.id}/members/${membershipId}`,
          first.anna.cookie,
        )
        .expect(204);

      queue.clear();
      const res = await kit
        .send('post', `/api/organizations/${first.org.id}/invitations`, first.anna.cookie)
        .send({ emails: [email], role: 'admin' })
        .expect(201);
      expect(res.body).toHaveLength(1);
      const token = tokenOf(queue.lastTo(email.toLowerCase()));
      const accepted = await kit
        .send('post', `/api/invitations/${token}/accept`, vera.cookie)
        .expect(200);

      expect(organizationResponseSchema.parse(accepted.body).role).toBe('admin');
      const user = await kit.prisma.user.findFirstOrThrow({ where: { email } });
      const rows = await kit.prisma.membership.findMany({
        where: { organizationId: first.org.id, userId: user.id },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: membershipId,
        status: 'active',
        role: 'admin',
        removedAt: null,
      });
    });
  });

  describe('POST /api/invitations/:token/decline', () => {
    it('marks the invitation declined and creates no membership', async () => {
      const email = uniqueEmail('vera');
      const { token, org, invitationId } = await anInvitation(email);
      const vera = await kit.signUp({ email });

      await kit.send('post', `/api/invitations/${token}/decline`, vera.cookie).expect(204);

      expect(await statusOf(invitationId)).toBe('declined');
      expect(await kit.prisma.membership.count({ where: { organizationId: org.id } })).toBe(1);
    });
  });
});
