import { beforeEach, describe, expect, it } from 'vitest';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { Invitation } from '../../domain/invitation.js';
import { OrganizationRoles } from '../../domain/organization-roles.js';
import {
  InvitationNotFoundError,
  InvitationNotPendingError,
} from '../../domain/organizations.errors.js';
import { FakeInvitationLinks } from '../../testing/fake-invitation-links.js';
import { FakeInvitationTokens } from '../../testing/fake-invitation-tokens.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryInvitationRepository } from '../../testing/in-memory-invitation.repository.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { InMemoryUserDirectory } from '../../testing/in-memory-user-directory.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { RecordingInvitationMailer } from '../../testing/recording-invitation-mailer.js';
import { GetInvitationLinkUseCase } from './get-invitation-link.use-case.js';
import { ListSentInvitationsUseCase } from './list-sent-invitations.use-case.js';
import { ResendInvitationUseCase } from './resend-invitation.use-case.js';
import { RevokeInvitationUseCase } from './revoke-invitation.use-case.js';

const SENT = new Date('2026-12-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const tokens = new FakeInvitationTokens();

describe('Managing sent invitations', () => {
  let invitations: InMemoryInvitationRepository;
  let mailer: RecordingInvitationMailer;
  let now: Date;
  let list: ListSentInvitationsUseCase;
  let resend: ResendInvitationUseCase;
  let revoke: RevokeInvitationUseCase;
  let getLink: GetInvitationLinkUseCase;

  const actor = { organizationId: 'org-1', membershipId: 'org-1-owner' };
  const aSent = async (id: string, email: string, sentAt = SENT, orgId = 'org-1') => {
    const issued = tokens.issue(id);
    const invitation = Invitation.send(
      { id, organizationId: orgId, email, role: OrganizationRoles.Member, invitedBy: 'user-1' },
      issued,
      sentAt,
    );
    await invitations.save(invitation);
    return { invitation, token: issued.token };
  };

  beforeEach(async () => {
    const organizations = new InMemoryOrganizationRepository();
    const users = new InMemoryUserDirectory();
    invitations = new InMemoryInvitationRepository();
    mailer = new RecordingInvitationMailer();
    now = new Date(SENT.getTime() + DAY);
    users.add({ id: 'user-1', name: 'Анна', email: 'anna@example.com', locale: 'ru' });
    users.add({ id: 'user-gleb', email: 'gleb@example.com', locale: 'en' });
    await organizations.save(anOrganization({ id: 'org-1', name: 'Acme', ownerId: 'user-1' }));
    const clock = { now: () => now } as FixedClock;
    const links = new FakeInvitationLinks();
    const unitOfWork = new ImmediateUnitOfWork();
    list = new ListSentInvitationsUseCase(organizations, invitations, users, clock);
    resend = new ResendInvitationUseCase(
      organizations,
      invitations,
      users,
      tokens,
      links,
      mailer,
      unitOfWork,
      clock,
    );
    revoke = new RevokeInvitationUseCase(organizations, invitations, users, unitOfWork, clock);
    getLink = new GetInvitationLinkUseCase(organizations, invitations, tokens, links, clock);
  });

  describe('listing', () => {
    it('shows pending, expired, revoked and declined invitations newest first and hides accepted ones', async () => {
      await aSent('i-pending', 'a@example.com', new Date(SENT.getTime() + 4 * DAY));
      await aSent('i-expired', 'b@example.com', SENT);
      const { invitation: revoked } = await aSent(
        'i-revoked',
        'c@example.com',
        new Date(SENT.getTime() + 3 * DAY),
      );
      revoked.revoke(now);
      const { invitation: accepted } = await aSent(
        'i-accepted',
        'd@example.com',
        new Date(SENT.getTime() + 2 * DAY),
      );
      accepted.accept('d@example.com', now);
      now = new Date(SENT.getTime() + 8 * DAY);

      const views = await list.execute(actor);

      expect(views.map(({ invitation, status }) => [invitation.id, status])).toEqual([
        ['i-pending', InvitationStatuses.Pending],
        ['i-revoked', InvitationStatuses.Revoked],
        ['i-expired', InvitationStatuses.Expired],
      ]);
      expect(views[0]?.invitedByName).toBe('Анна');
    });

    it('does not show invitations of another organization', async () => {
      await aSent('i-other', 'a@example.com', SENT, 'org-2');

      expect(await list.execute(actor)).toEqual([]);
    });
  });

  describe('sending again', () => {
    it('gives an expired invitation a new token and a new term and queues a mail', async () => {
      const { invitation, token } = await aSent('i-1', 'vera@example.com');
      now = new Date(SENT.getTime() + 8 * DAY);

      const view = await resend.execute({ ...actor, invitationId: 'i-1' });

      expect(view.status).toBe(InvitationStatuses.Pending);
      expect(invitation.expiresAt).toEqual(new Date(now.getTime() + 7 * DAY));
      const newToken = tokens.tokenFor('i-1', invitation.tokenNonce);
      expect(newToken).not.toBe(token);
      expect(invitation.tokenHash).toBe(tokens.hash(newToken));
      expect(mailer.mails).toEqual([
        {
          to: 'vera@example.com',
          inviterName: 'Анна',
          organizationName: 'Acme',
          url: `https://takt.test/invite/${newToken}`,
          locale: 'ru',
        },
      ]);
    });

    it('writes the mail in the language of the recipient when the address has an account', async () => {
      await aSent('i-1', 'gleb@example.com');

      await resend.execute({ ...actor, invitationId: 'i-1' });

      expect(mailer.mails[0]?.locale).toBe('en');
    });

    it('refuses a revoked invitation and sends nothing', async () => {
      const { invitation } = await aSent('i-1', 'vera@example.com');
      invitation.revoke(now);

      await expect(resend.execute({ ...actor, invitationId: 'i-1' })).rejects.toThrow(
        InvitationNotPendingError,
      );
      expect(mailer.mails).toHaveLength(0);
    });

    it('does not find an invitation of another organization', async () => {
      await aSent('i-other', 'a@example.com', SENT, 'org-2');

      await expect(resend.execute({ ...actor, invitationId: 'i-other' })).rejects.toThrow(
        InvitationNotFoundError,
      );
    });
  });

  describe('revoking', () => {
    it('makes a pending invitation revoked', async () => {
      await aSent('i-1', 'vera@example.com');

      const view = await revoke.execute({ ...actor, invitationId: 'i-1' });

      expect(view.status).toBe(InvitationStatuses.Revoked);
      expect((await invitations.findById('i-1'))?.status).toBe(InvitationStatuses.Revoked);
    });

    it('refuses an invitation that is not pending', async () => {
      const { invitation } = await aSent('i-1', 'vera@example.com');
      invitation.revoke(now);

      await expect(revoke.execute({ ...actor, invitationId: 'i-1' })).rejects.toThrow(
        InvitationNotPendingError,
      );
    });
  });

  describe('link', () => {
    it('returns the link of the issued token without changing it', async () => {
      const { token, invitation } = await aSent('i-1', 'vera@example.com');

      const url = await getLink.execute({ ...actor, invitationId: 'i-1' });

      expect(url).toBe(`https://takt.test/invite/${token}`);
      expect(invitation.tokenHash).toBe(tokens.hash(token));
    });

    it('refuses an invitation that is not pending', async () => {
      await aSent('i-1', 'vera@example.com');
      now = new Date(SENT.getTime() + 8 * DAY);

      await expect(getLink.execute({ ...actor, invitationId: 'i-1' })).rejects.toThrow(
        InvitationNotPendingError,
      );
    });
  });
});
