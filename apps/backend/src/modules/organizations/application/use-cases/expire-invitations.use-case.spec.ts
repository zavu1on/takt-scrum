import { beforeEach, describe, expect, it } from 'vitest';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { Invitation } from '../../domain/invitation.js';
import { OrganizationRoles } from '../../domain/organization-roles.js';
import { FakeInvitationTokens } from '../../testing/fake-invitation-tokens.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryInvitationRepository } from '../../testing/in-memory-invitation.repository.js';
import { ExpireInvitationsUseCase } from './expire-invitations.use-case.js';

const NOW = new Date('2026-12-20T03:00:00Z');
const TERM = 7 * 24 * 60 * 60 * 1000;

describe('ExpireInvitationsUseCase', () => {
  const tokens = new FakeInvitationTokens();
  let invitations: InMemoryInvitationRepository;
  let expire: ExpireInvitationsUseCase;

  beforeEach(() => {
    invitations = new InMemoryInvitationRepository();
    expire = new ExpireInvitationsUseCase(invitations, new FixedClock(NOW));
  });

  /** Stores a pending invitation that expires at `expiresAt`. */
  const anInvitation = async (id: string, expiresAt: Date, organizationId = 'org-1') => {
    const invitation = Invitation.send(
      {
        id,
        organizationId,
        email: `${id}@example.com`,
        role: OrganizationRoles.Member,
        invitedBy: 'user-1',
      },
      tokens.issue(id),
      new Date(expiresAt.getTime() - TERM),
    );
    await invitations.save(invitation);
    return invitation;
  };

  it('expires a pending invitation whose term ends right now, in every organization', async () => {
    const first = await anInvitation('i-1', NOW);
    const second = await anInvitation('i-2', new Date(NOW.getTime() - TERM), 'org-2');

    await expire.execute();

    expect(first.status).toBe(InvitationStatuses.Expired);
    expect(second.status).toBe(InvitationStatuses.Expired);
    expect(first.expiresAt).toEqual(NOW);
  });

  it('keeps an invitation that expires in a minute', async () => {
    const later = await anInvitation('i-later', new Date(NOW.getTime() + 60_000));

    await expire.execute();

    expect(later.status).toBe(InvitationStatuses.Pending);
  });

  it('keeps the status of answered invitations whose term is over', async () => {
    const term = new Date(NOW.getTime() - 60_000);
    const whileValid = new Date(term.getTime() - 60_000);
    const accepted = await anInvitation('accepted', term);
    accepted.accept('accepted@example.com', whileValid);
    const declined = await anInvitation('declined', term);
    declined.decline('declined@example.com', whileValid);
    const revoked = await anInvitation('revoked', term);
    revoked.revoke(whileValid);

    await expire.execute();

    expect([accepted.status, declined.status, revoked.status]).toEqual([
      InvitationStatuses.Accepted,
      InvitationStatuses.Declined,
      InvitationStatuses.Revoked,
    ]);
  });
});
