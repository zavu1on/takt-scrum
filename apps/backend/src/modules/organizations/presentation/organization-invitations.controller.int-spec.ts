import type { INestApplication } from '@nestjs/common';
import {
  alreadyInvitedDetailsSchema,
  apiErrorSchema,
  invitationLinkResponseSchema,
  sentInvitationResponseSchema,
  sentInvitationsResponseSchema,
} from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { MailQueue } from '../../../mail/application/ports/mail-queue.js';
import { InvitationMessage } from '../../../mail/domain/mail-message.js';
import type { RecordingMailQueue } from '../../../mail/testing/recording-mail-queue.js';
import { InvitationTokens } from '../application/ports/invitation-tokens.js';
import { uniqueEmail } from '../../../../test/auth-helpers.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const DAY = 24 * 60 * 60 * 1000;

describe('organization invitations (integration)', () => {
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

  /** Anna owns "Acme" with a confirmed email. */
  const anAcme = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    await kit.verifyEmail(anna.email);
    const org = await kit.createOrganization(anna.cookie);
    return { anna, org };
  };
  const invitationsUrl = (orgId: string) => `/api/organizations/${orgId}/invitations`;
  const invite = (cookie: string[], orgId: string, emails: string[], role = 'member') =>
    kit.send('post', invitationsUrl(orgId), cookie).send({ emails, role });
  const linkOf = (message: unknown) => (message as InvitationMessage).url;
  const tokenOf = (url: string) => url.split('/invite/')[1]!;
  const error = (body: unknown) => apiErrorSchema.parse(body);

  describe('POST /api/organizations/:orgId/invitations', () => {
    it('creates a pending invitation for a lowercased address and queues the mail', async () => {
      const { anna, org } = await anAcme();
      const email = uniqueEmail('Vera');

      const res = await invite(anna.cookie, org.id, [email]).expect(201);

      const [created] = sentInvitationsResponseSchema.parse(res.body);
      expect(created).toMatchObject({
        email: email.toLowerCase(),
        role: 'member',
        status: 'pending',
        invitedByName: 'Анна',
      });
      expect(Date.parse(created!.expiresAt) - Date.parse(created!.sentAt)).toBe(7 * DAY);
      const mail = queue.lastTo(email.toLowerCase());
      expect(mail).toBeInstanceOf(InvitationMessage);
      expect(mail?.render().subject).toBe('Анна приглашает вас в Acme в Takt');
    });

    it('creates one invitation and one mail per different address', async () => {
      const { anna, org } = await anAcme();
      const [vera, gleb] = [uniqueEmail('vera'), uniqueEmail('gleb')];
      queue.clear();

      const res = await invite(anna.cookie, org.id, [vera, gleb, vera.toUpperCase()]).expect(201);

      expect(sentInvitationsResponseSchema.parse(res.body)).toHaveLength(2);
      expect(queue.messages.map((message) => message.to)).toEqual([vera, gleb]);
    });

    it.each([
      ['an empty list', () => ({ emails: [], role: 'member' })],
      [
        '21 addresses',
        () => ({
          emails: Array.from({ length: 21 }, (_, i) => `u${i}@example.com`),
          role: 'member',
        }),
      ],
      ['a malformed email', () => ({ emails: ['not-an-email'], role: 'member' })],
      ['the role owner', () => ({ emails: ['vera@example.com'], role: 'owner' })],
    ])('answers 400 and creates nothing for %s', async (_name, body) => {
      const { anna, org } = await anAcme();

      await kit.send('post', invitationsUrl(org.id), anna.cookie).send(body()).expect(400);

      expect(await kit.prisma.invitation.count({ where: { organizationId: org.id } })).toBe(0);
    });

    it('refuses an Owner whose email is not confirmed with EMAIL_NOT_VERIFIED', async () => {
      const anna = await kit.signUp();
      const org = await kit.createOrganization(anna.cookie);

      const res = await invite(anna.cookie, org.id, ['vera@example.com']).expect(403);

      expect(error(res.body).code).toBe('EMAIL_NOT_VERIFIED');
      expect(await kit.prisma.invitation.count({ where: { organizationId: org.id } })).toBe(0);
    });

    it('refuses a Member with FORBIDDEN_ROLE', async () => {
      const { org } = await anAcme();
      const vera = await kit.signUp();
      await kit.verifyEmail(vera.email);
      await kit.addMember(org.id, vera.email, 'member');

      const res = await invite(vera.cookie, org.id, ['gleb@example.com']).expect(403);

      expect(error(res.body).code).toBe('FORBIDDEN_ROLE');
    });

    it('rejects the whole request when an address is a member already', async () => {
      const { anna, org } = await anAcme();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');
      const gleb = uniqueEmail('gleb');

      const res = await invite(anna.cookie, org.id, [vera.email, gleb]).expect(409);

      expect(error(res.body).code).toBe('ALREADY_MEMBER');
      expect(alreadyInvitedDetailsSchema.parse(error(res.body).details)).toEqual({
        emails: [vera.email.toLowerCase()],
      });
      expect(await kit.prisma.invitation.count({ where: { organizationId: org.id } })).toBe(0);
    });

    it('rejects an address with a pending invitation with the address in details.emails', async () => {
      const { anna, org } = await anAcme();
      const vera = uniqueEmail('vera');
      await invite(anna.cookie, org.id, [vera]).expect(201);

      const res = await invite(anna.cookie, org.id, [vera]).expect(409);

      expect(error(res.body).code).toBe('ALREADY_INVITED');
      expect(alreadyInvitedDetailsSchema.parse(error(res.body).details)).toEqual({
        emails: [vera],
      });
    });

    it('invites again after the term of the old invitation passed and stores the old one as expired', async () => {
      const { anna, org } = await anAcme();
      const vera = uniqueEmail('vera');
      await invite(anna.cookie, org.id, [vera]).expect(201);
      await kit.prisma.invitation.updateMany({
        where: { organizationId: org.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      const res = await invite(anna.cookie, org.id, [vera]).expect(201);

      const rows = await kit.prisma.invitation.findMany({
        where: { organizationId: org.id },
        orderBy: { sentAt: 'asc' },
      });
      expect(rows.map((row) => row.status)).toEqual(['expired', 'pending']);
      expect(sentInvitationsResponseSchema.parse(res.body)[0]?.status).toBe('pending');
    });

    it('does not keep the token of the link in the invitations table', async () => {
      const { anna, org } = await anAcme();
      const vera = uniqueEmail('vera');
      await invite(anna.cookie, org.id, [vera]).expect(201);
      const token = tokenOf(linkOf(queue.lastTo(vera)));

      const row = await kit.prisma.invitation.findFirstOrThrow({
        where: { organizationId: org.id },
      });

      expect(Object.values(row).map(String)).not.toContain(token);
      expect(row.tokenHash).toBe(app.get(InvitationTokens).hash(token));
    });
  });

  describe('GET /api/organizations/:orgId/invitations', () => {
    it('lists pending, expired, revoked and declined invitations newest first without accepted ones', async () => {
      const { anna, org } = await anAcme();
      const emails = ['one', 'two', 'three', 'four'].map((name) => uniqueEmail(name));
      const ids: string[] = [];
      for (const email of emails) {
        const res = await invite(anna.cookie, org.id, [email]).expect(201);
        ids.push(sentInvitationsResponseSchema.parse(res.body)[0]!.id);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await kit.send('post', `${invitationsUrl(org.id)}/${ids[1]}/revoke`, anna.cookie).expect(200);
      await kit.prisma.invitation.update({ where: { id: ids[2]! }, data: { status: 'accepted' } });
      await kit.prisma.invitation.update({
        where: { id: ids[0]! },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      await kit.prisma.invitation.update({ where: { id: ids[3]! }, data: { status: 'declined' } });

      const res = await kit.send('get', invitationsUrl(org.id), anna.cookie).expect(200);

      const list = sentInvitationsResponseSchema.parse(res.body);
      expect(list.map(({ email, status }) => [email, status])).toEqual([
        [emails[3], 'declined'],
        [emails[1], 'revoked'],
        [emails[0], 'expired'],
      ]);
    });

    it('refuses a Member with FORBIDDEN_ROLE', async () => {
      const { org } = await anAcme();
      const vera = await kit.signUp();
      await kit.addMember(org.id, vera.email, 'member');

      const res = await kit.send('get', invitationsUrl(org.id), vera.cookie).expect(403);

      expect(error(res.body).code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('POST /api/organizations/:orgId/invitations/:invitationId/resend', () => {
    const invited = async () => {
      const { anna, org } = await anAcme();
      const vera = uniqueEmail('vera');
      const res = await invite(anna.cookie, org.id, [vera]).expect(201);
      const [created] = sentInvitationsResponseSchema.parse(res.body);
      return { anna, org, vera, id: created!.id };
    };
    const resend = (cookie: string[], orgId: string, id: string) =>
      kit.send('post', `${invitationsUrl(orgId)}/${id}/resend`, cookie);

    it('makes an expired invitation pending for 7 more days and queues a new mail', async () => {
      const { anna, org, vera, id } = await invited();
      await kit.prisma.invitation.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      queue.clear();

      const res = await resend(anna.cookie, org.id, id).expect(200);

      const body = sentInvitationResponseSchema.parse(res.body);
      expect(body.status).toBe('pending');
      expect(Date.parse(body.expiresAt) - Date.parse(body.sentAt)).toBe(7 * DAY);
      expect(queue.messages.map((message) => message.to)).toEqual([vera]);
    });

    it('stops the old link and starts the new one', async () => {
      const { anna, org, vera, id } = await invited();
      const oldToken = tokenOf(linkOf(queue.lastTo(vera)));

      await resend(anna.cookie, org.id, id).expect(200);

      const newToken = tokenOf(linkOf(queue.lastTo(vera)));
      const tokens = app.get(InvitationTokens);
      expect(newToken).not.toBe(oldToken);
      expect(
        await kit.prisma.invitation.findUnique({ where: { tokenHash: tokens.hash(oldToken) } }),
      ).toBeNull();
      expect(
        (await kit.prisma.invitation.findUnique({ where: { tokenHash: tokens.hash(newToken) } }))
          ?.id,
      ).toBe(id);
    });

    it('refuses a revoked invitation with INVITATION_NOT_PENDING', async () => {
      const { anna, org, id } = await invited();
      await kit.send('post', `${invitationsUrl(org.id)}/${id}/revoke`, anna.cookie).expect(200);
      queue.clear();

      const res = await resend(anna.cookie, org.id, id).expect(409);

      expect(error(res.body).code).toBe('INVITATION_NOT_PENDING');
      expect(queue.messages).toHaveLength(0);
    });

    it('answers 404 for an invitation of another organization and for an id that is not a UUID', async () => {
      const { anna, org } = await anAcme();
      const other = await invited();

      const foreign = await resend(anna.cookie, org.id, other.id).expect(404);
      const garbage = await resend(anna.cookie, org.id, 'not-a-uuid').expect(404);

      expect(error(foreign.body).code).toBe('INVITATION_NOT_FOUND');
      expect(error(garbage.body).code).toBe('INVITATION_NOT_FOUND');
    });
  });

  describe('POST /api/organizations/:orgId/invitations/:invitationId/revoke', () => {
    it('makes a pending invitation revoked and refuses a second revoke', async () => {
      const { anna, org } = await anAcme();
      const res = await invite(anna.cookie, org.id, [uniqueEmail('vera')]).expect(201);
      const id = sentInvitationsResponseSchema.parse(res.body)[0]!.id;
      const url = `${invitationsUrl(org.id)}/${id}/revoke`;

      const revoked = await kit.send('post', url, anna.cookie).expect(200);
      const again = await kit.send('post', url, anna.cookie).expect(409);

      expect(sentInvitationResponseSchema.parse(revoked.body).status).toBe('revoked');
      expect(error(again.body).code).toBe('INVITATION_NOT_PENDING');
    });
  });

  describe('GET /api/organizations/:orgId/invitations/:invitationId/link', () => {
    it('returns the same link as the mail', async () => {
      const { anna, org } = await anAcme();
      const vera = uniqueEmail('vera');
      const res = await invite(anna.cookie, org.id, [vera]).expect(201);
      const id = sentInvitationsResponseSchema.parse(res.body)[0]!.id;

      const link = await kit
        .send('get', `${invitationsUrl(org.id)}/${id}/link`, anna.cookie)
        .expect(200);

      expect(invitationLinkResponseSchema.parse(link.body).url).toBe(linkOf(queue.lastTo(vera)));
    });

    it('refuses a revoked invitation with INVITATION_NOT_PENDING', async () => {
      const { anna, org } = await anAcme();
      const res = await invite(anna.cookie, org.id, [uniqueEmail('vera')]).expect(201);
      const id = sentInvitationsResponseSchema.parse(res.body)[0]!.id;
      await kit.send('post', `${invitationsUrl(org.id)}/${id}/revoke`, anna.cookie).expect(200);

      const link = await kit
        .send('get', `${invitationsUrl(org.id)}/${id}/link`, anna.cookie)
        .expect(409);

      expect(error(link.body).code).toBe('INVITATION_NOT_PENDING');
    });
  });
});
