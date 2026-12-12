import { beforeEach, describe, expect, it } from 'vitest';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { Invitation } from '../../domain/invitation.js';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import {
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationNotPendingError,
} from '../../domain/organizations.errors.js';
import { FakeInvitationTokens } from '../../testing/fake-invitation-tokens.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryInvitationRepository } from '../../testing/in-memory-invitation.repository.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { InMemoryUserDirectory } from '../../testing/in-memory-user-directory.js';
import { anOrganization } from '../../testing/organization.factory.js';
import type { FixedClock } from '../../testing/fixed-clock.js';
import { AcceptInvitationUseCase } from './accept-invitation.use-case.js';
import { DeclineInvitationUseCase } from './decline-invitation.use-case.js';
import { ListIncomingInvitationsUseCase } from './list-incoming-invitations.use-case.js';
import { ViewInvitationByTokenUseCase } from './view-invitation-by-token.use-case.js';

const SENT = new Date('2026-12-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const tokens = new FakeInvitationTokens();

const vera = { id: 'user-vera', email: 'vera@example.com', emailVerified: true };
const gleb = { id: 'user-gleb', email: 'gleb@example.com', emailVerified: true };

describe('Answering invitations', () => {
  let organizations: InMemoryOrganizationRepository;
  let invitations: InMemoryInvitationRepository;
  let users: InMemoryUserDirectory;
  let now: Date;
  let view: ViewInvitationByTokenUseCase;
  let accept: AcceptInvitationUseCase;
  let decline: DeclineInvitationUseCase;
  let listIncoming: ListIncomingInvitationsUseCase;

  const aSent = async (id: string, email = 'vera@example.com', role = OrganizationRoles.Member) => {
    const issued = tokens.issue(id);
    const invitation = Invitation.send(
      { id, organizationId: 'org-1', email, role, invitedBy: 'user-anna' },
      issued,
      SENT,
    );
    await invitations.save(invitation);
    return { invitation, token: issued.token };
  };

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    invitations = new InMemoryInvitationRepository();
    users = new InMemoryUserDirectory();
    now = new Date(SENT.getTime() + DAY);
    users.add({ id: 'user-anna', name: 'Анна', email: 'anna@example.com' });
    await organizations.save(anOrganization({ id: 'org-1', name: 'Acme', ownerId: 'user-anna' }));
    const clock = { now: () => now } as FixedClock;
    const unitOfWork = new ImmediateUnitOfWork();
    view = new ViewInvitationByTokenUseCase(organizations, invitations, users, tokens, clock);
    accept = new AcceptInvitationUseCase(organizations, invitations, tokens, unitOfWork, clock);
    decline = new DeclineInvitationUseCase(invitations, tokens, clock);
    listIncoming = new ListIncomingInvitationsUseCase(organizations, invitations, users, clock);
  });

  describe('viewing by token', () => {
    it('shows the organization, the inviter and whether the account exists', async () => {
      const { token } = await aSent('i-1');

      expect(await view.execute({ token })).toMatchObject({
        organizationName: 'Acme',
        invitedByName: 'Анна',
        status: InvitationStatuses.Pending,
        accountExists: false,
      });
      users.add(vera);
      expect(await view.execute({ token })).toMatchObject({ accountExists: true });
    });

    it('shows an expired status after the term', async () => {
      const { token } = await aSent('i-1');
      now = new Date(SENT.getTime() + 8 * DAY);

      expect(await view.execute({ token })).toMatchObject({ status: InvitationStatuses.Expired });
    });

    it('does not know an unknown token', async () => {
      await expect(view.execute({ token: 'nope' })).rejects.toBeInstanceOf(InvitationNotFoundError);
    });
  });

  describe('accepting by token', () => {
    it('adds the invitee as a member with the role of the invitation and marks it accepted', async () => {
      const { token, invitation } = await aSent('i-1', 'vera@example.com', OrganizationRoles.Admin);

      const result = await accept.execute({ user: vera, ref: { token } });

      expect(result.organization.name.value).toBe('Acme');
      expect(result.membership).toMatchObject({
        userId: 'user-vera',
        role: OrganizationRoles.Admin,
        status: MembershipStatuses.Active,
      });
      expect(invitation.status).toBe(InvitationStatuses.Accepted);
      const stored = await organizations.findById('org-1');
      expect(stored?.membershipOf('user-vera')?.role).toBe(OrganizationRoles.Admin);
    });

    it('accepts for an unconfirmed email and a different letter case', async () => {
      const { token } = await aSent('i-1');

      await accept.execute({
        user: { ...vera, email: 'Vera@Example.com', emailVerified: false },
        ref: { token },
      });

      expect((await organizations.findById('org-1'))?.membershipOf('user-vera')).toBeDefined();
    });

    it('restores a removed membership instead of adding a second one', async () => {
      await organizations.save(
        anOrganization({
          id: 'org-1',
          name: 'Acme',
          ownerId: 'user-anna',
          extraMemberships: [
            Membership.restore({
              id: 'm-vera',
              userId: 'user-vera',
              role: OrganizationRoles.Member,
              status: MembershipStatuses.Removed,
              joinedAt: SENT,
              removedAt: SENT,
              lastVisitedAt: null,
            }),
          ],
        }),
      );
      const { token } = await aSent('i-1', 'vera@example.com', OrganizationRoles.Admin);

      await accept.execute({ user: vera, ref: { token } });

      const stored = (await organizations.findById('org-1'))!;
      const own = stored.memberships.filter((member) => member.userId === 'user-vera');
      expect(own).toHaveLength(1);
      expect(own[0]).toMatchObject({
        id: 'm-vera',
        role: OrganizationRoles.Admin,
        status: 'active',
      });
    });

    it('refuses another email and creates no membership', async () => {
      const { token, invitation } = await aSent('i-1');

      await expect(accept.execute({ user: gleb, ref: { token } })).rejects.toBeInstanceOf(
        InvitationEmailMismatchError,
      );
      expect((await organizations.findById('org-1'))?.membershipOf('user-gleb')).toBeUndefined();
      expect(invitation.status).toBe(InvitationStatuses.Pending);
    });

    it('refuses an expired invitation', async () => {
      const { token } = await aSent('i-1');
      now = new Date(SENT.getTime() + 8 * DAY);

      await expect(accept.execute({ user: vera, ref: { token } })).rejects.toBeInstanceOf(
        InvitationExpiredError,
      );
    });

    it('refuses an invitation that is already accepted', async () => {
      const { token } = await aSent('i-1');
      await accept.execute({ user: vera, ref: { token } });

      await expect(accept.execute({ user: vera, ref: { token } })).rejects.toBeInstanceOf(
        InvitationNotPendingError,
      );
    });

    it('refuses a revoked invitation', async () => {
      const { token, invitation } = await aSent('i-2');
      invitation.revoke(now);

      await expect(accept.execute({ user: vera, ref: { token } })).rejects.toBeInstanceOf(
        InvitationNotPendingError,
      );
    });

    it('does not know an unknown token', async () => {
      await expect(accept.execute({ user: vera, ref: { token: 'nope' } })).rejects.toBeInstanceOf(
        InvitationNotFoundError,
      );
    });
  });

  describe('declining', () => {
    it('marks the invitation declined and creates no membership', async () => {
      const { token, invitation } = await aSent('i-1');

      await decline.execute({ user: vera, ref: { token } });

      expect(invitation.status).toBe(InvitationStatuses.Declined);
      expect((await organizations.findById('org-1'))?.membershipOf('user-vera')).toBeUndefined();
    });

    it('refuses another email', async () => {
      const { token } = await aSent('i-1');

      await expect(decline.execute({ user: gleb, ref: { token } })).rejects.toBeInstanceOf(
        InvitationEmailMismatchError,
      );
    });
  });

  describe('incoming invitations', () => {
    it('lists pending invitations of a confirmed email with the organization and the inviter', async () => {
      await aSent('i-1');
      await aSent('i-other', 'gleb@example.com');

      const list = await listIncoming.execute({ user: vera });

      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ invitedByName: 'Анна' });
      expect(list[0]!.organization.name.value).toBe('Acme');
      expect(list[0]!.invitation.id).toBe('i-1');
    });

    it('lists nothing for an unconfirmed email', async () => {
      await aSent('i-1');

      expect(await listIncoming.execute({ user: { ...vera, emailVerified: false } })).toEqual([]);
    });

    it('hides expired invitations', async () => {
      await aSent('i-1');
      now = new Date(SENT.getTime() + 8 * DAY);

      expect(await listIncoming.execute({ user: vera })).toEqual([]);
    });

    it('accepts by id and then no longer lists the invitation', async () => {
      await aSent('i-1');

      await accept.execute({ user: vera, ref: { invitationId: 'i-1' } });

      expect(await listIncoming.execute({ user: vera })).toEqual([]);
      expect((await organizations.findById('org-1'))?.membershipOf('user-vera')).toBeDefined();
    });

    it('does not find the invitation by id for an unconfirmed email or another user', async () => {
      await aSent('i-1');

      await expect(
        accept.execute({ user: { ...vera, emailVerified: false }, ref: { invitationId: 'i-1' } }),
      ).rejects.toBeInstanceOf(InvitationNotFoundError);
      await expect(
        accept.execute({ user: gleb, ref: { invitationId: 'i-1' } }),
      ).rejects.toBeInstanceOf(InvitationNotFoundError);
      await expect(
        decline.execute({ user: gleb, ref: { invitationId: 'i-1' } }),
      ).rejects.toBeInstanceOf(InvitationNotFoundError);
    });

    it('declines by id', async () => {
      const { invitation } = await aSent('i-1');

      await decline.execute({ user: vera, ref: { invitationId: 'i-1' } });

      expect(invitation.status).toBe(InvitationStatuses.Declined);
    });
  });
});
