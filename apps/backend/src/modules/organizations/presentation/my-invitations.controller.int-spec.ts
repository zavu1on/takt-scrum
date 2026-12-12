import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  incomingInvitationsResponseSchema,
  organizationResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, uniqueEmail } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const incomingSchema = incomingInvitationsResponseSchema;

describe('incoming invitations (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Anna owns "Acme" and invites the address. */
  const anInvitation = async (email: string, role = 'member') => {
    const anna = await kit.signUp({ name: 'Анна' });
    await kit.verifyEmail(anna.email);
    const org = await kit.createOrganization(anna.cookie);
    const res = await kit
      .send('post', `/api/organizations/${org.id}/invitations`, anna.cookie)
      .send({ emails: [email], role })
      .expect(201);
    return { anna, org, invitationId: (res.body as { id: string }[])[0]!.id };
  };
  const incoming = async (cookie: string[]) =>
    incomingSchema.parse((await kit.send('get', '/api/me/invitations', cookie).expect(200)).body);

  it('lists the invitation of a confirmed user with the organization, role and inviter', async () => {
    const email = uniqueEmail('vera');
    const { org, invitationId } = await anInvitation(email, 'admin');
    const vera = await kit.signUp({ email });
    await kit.verifyEmail(email);

    const list = await incoming(vera.cookie);

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: invitationId,
      organization: { name: 'Acme', slug: org.slug, logoUrl: null },
      role: 'admin',
      invitedByName: 'Анна',
    });
  });

  it('gives an empty list and 404 INVITATION_NOT_FOUND to an unconfirmed user with the same email', async () => {
    const email = uniqueEmail('vera');
    const gleb = await kit.signUp({ email });
    const { invitationId } = await anInvitation(email);

    expect(await incoming(gleb.cookie)).toEqual([]);
    const res = await kit
      .send('post', `/api/me/invitations/${invitationId}/accept`, gleb.cookie)
      .expect(404);
    expect(apiErrorSchema.parse(res.body).code).toBe('INVITATION_NOT_FOUND');
    await kit.send('post', `/api/me/invitations/${invitationId}/decline`, gleb.cookie).expect(404);
  });

  it('answers 404 for an id that is not a UUID and for an invitation of someone else', async () => {
    const { invitationId } = await anInvitation(uniqueEmail('vera'));
    const gleb = await kit.signUp();
    await kit.verifyEmail(gleb.email);

    const malformed = await kit.send('post', '/api/me/invitations/nope/accept', gleb.cookie);
    const foreign = await kit.send(
      'post',
      `/api/me/invitations/${invitationId}/accept`,
      gleb.cookie,
    );
    expect([malformed.status, foreign.status]).toEqual([404, 404]);
  });

  it('answers 401 without a session', async () => {
    const res = await request(app.getHttpServer()).get('/api/me/invitations').set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  });

  it('makes the user a member on accept and removes the invitation from the list', async () => {
    const email = uniqueEmail('vera');
    const { org, invitationId } = await anInvitation(email);
    const vera = await kit.signUp({ email });
    await kit.verifyEmail(email);

    const res = await kit
      .send('post', `/api/me/invitations/${invitationId}/accept`, vera.cookie)
      .expect(200);

    expect(organizationResponseSchema.parse(res.body)).toMatchObject({
      id: org.id,
      role: 'member',
    });
    expect(await incoming(vera.cookie)).toEqual([]);
  });

  it('removes a declined invitation from the list and creates no membership', async () => {
    const email = uniqueEmail('vera');
    const { org, invitationId } = await anInvitation(email);
    const vera = await kit.signUp({ email });
    await kit.verifyEmail(email);

    await kit.send('post', `/api/me/invitations/${invitationId}/decline`, vera.cookie).expect(204);

    expect(await incoming(vera.cookie)).toEqual([]);
    expect(await kit.prisma.membership.count({ where: { organizationId: org.id } })).toBe(1);
  });

  it('removes a revoked invitation from the list', async () => {
    const email = uniqueEmail('vera');
    const { anna, org, invitationId } = await anInvitation(email);
    const vera = await kit.signUp({ email });
    await kit.verifyEmail(email);
    expect(await incoming(vera.cookie)).toHaveLength(1);

    await kit
      .send('post', `/api/organizations/${org.id}/invitations/${invitationId}/revoke`, anna.cookie)
      .expect(200);

    expect(await incoming(vera.cookie)).toEqual([]);
  });

  it('hides an invitation whose term is over', async () => {
    const email = uniqueEmail('vera');
    const { invitationId } = await anInvitation(email);
    const vera = await kit.signUp({ email });
    await kit.verifyEmail(email);
    await kit.prisma.invitation.update({
      where: { id: invitationId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await incoming(vera.cookie)).toEqual([]);
    await kit.send('post', `/api/me/invitations/${invitationId}/accept`, vera.cookie).expect(410);
  });
});
