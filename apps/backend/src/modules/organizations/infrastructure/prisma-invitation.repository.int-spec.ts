import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { InvitationStatuses } from '../domain/invitation-statuses.js';
import { Invitation } from '../domain/invitation.js';
import { Organization } from '../domain/organization.js';
import { OrganizationRoles } from '../domain/organization-roles.js';
import { AlreadyInvitedError } from '../domain/organizations.errors.js';
import { PrismaInvitationRepository } from './prisma-invitation.repository.js';
import { PrismaOrganizationRepository } from './prisma-organization.repository.js';

// Far in the future: the job `expire-invitations` of another test file runs on the same database
// and would expire a row whose term is over.
const NOW = new Date('2099-12-12T10:00:00Z');

describe('PrismaInvitationRepository', () => {
  let app: INestApplication;
  let repository: PrismaInvitationRepository;
  let organizationId: string;

  const anInvitation = (email: string, sentAt = NOW) =>
    Invitation.send(
      {
        id: newId(),
        organizationId,
        email,
        role: OrganizationRoles.Member,
        invitedBy: newId(),
      },
      { hash: `hash-${newId()}`, nonce: `nonce-${newId()}` },
      sentAt,
    );

  beforeAll(async () => {
    app = await createTestApp();
    repository = new PrismaInvitationRepository(app.get(PrismaService));
    organizationId = newId();
    await new PrismaOrganizationRepository(app.get(PrismaService)).save(
      Organization.found(
        {
          id: organizationId,
          name: 'Acme',
          slug: `inv-${newId().slice(-12)}`,
          timezone: 'Europe/Moscow',
          ownerId: newId(),
          ownerMembershipId: newId(),
        },
        NOW,
      ),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves an invitation and reads it back by id and by token hash', async () => {
    const invitation = anInvitation('read@example.com');

    await repository.save(invitation);

    const byId = await repository.findById(invitation.id);
    expect(byId).toMatchObject({
      email: 'read@example.com',
      role: 'member',
      status: 'pending',
      tokenNonce: invitation.tokenNonce,
      expiresAt: invitation.expiresAt,
      respondedAt: null,
    });
    expect((await repository.findByTokenHash(invitation.tokenHash))?.id).toBe(invitation.id);
    expect(await repository.findByTokenHash('unknown')).toBeNull();
  });

  it('updates a stored invitation', async () => {
    const invitation = anInvitation('update@example.com');
    await repository.save(invitation);

    invitation.revoke(NOW);
    await repository.save(invitation);

    expect((await repository.findById(invitation.id))?.status).toBe(InvitationStatuses.Revoked);
  });

  it('does not let two pending invitations for one email exist and reports ALREADY_INVITED', async () => {
    await repository.save(anInvitation('clash@example.com'));

    const error = await repository.save(anInvitation('clash@example.com')).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AlreadyInvitedError);
    expect((error as AlreadyInvitedError).emails).toEqual(['clash@example.com']);
  });

  it('allows a new pending invitation next to a revoked one', async () => {
    const old = anInvitation('again@example.com');
    old.revoke(NOW);
    await repository.save(old);

    await expect(repository.save(anInvitation('again@example.com'))).resolves.toBeUndefined();
  });

  it('finds the stored pending invitations of the given emails only', async () => {
    const pending = anInvitation('pending-find@example.com');
    const revoked = anInvitation('revoked-find@example.com');
    revoked.revoke(NOW);
    await repository.saveAll([pending, revoked, anInvitation('other-find@example.com')]);

    const found = await repository.findPendingByEmails(organizationId, [
      'pending-find@example.com',
      'revoked-find@example.com',
    ]);

    expect(found.map((item) => item.id)).toEqual([pending.id]);
  });

  it('lists the invitations of the organization without accepted ones, newest first', async () => {
    const org = newId();
    const make = (email: string, day: number) =>
      Invitation.send(
        {
          id: newId(),
          organizationId: org,
          email,
          role: OrganizationRoles.Admin,
          invitedBy: newId(),
        },
        { hash: `h-${newId()}`, nonce: 'n' },
        new Date(`2026-12-0${day}T10:00:00Z`),
      );
    await new PrismaOrganizationRepository(app.get(PrismaService)).save(
      Organization.found(
        {
          id: org,
          name: 'Other',
          slug: `lst-${newId().slice(-12)}`,
          timezone: 'Europe/Moscow',
          ownerId: newId(),
          ownerMembershipId: newId(),
        },
        NOW,
      ),
    );
    const old = make('old@example.com', 1);
    const accepted = make('accepted@example.com', 2);
    accepted.accept('accepted@example.com', accepted.sentAt);
    const recent = make('recent@example.com', 3);
    await repository.saveAll([old, accepted, recent]);

    const list = await repository.listByOrganization(org);

    expect(list.map((item) => item.email)).toEqual(['recent@example.com', 'old@example.com']);
  });
});
