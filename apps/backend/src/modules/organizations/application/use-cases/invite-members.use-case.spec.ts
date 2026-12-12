import { beforeEach, describe, expect, it } from 'vitest';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { Invitation } from '../../domain/invitation.js';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import {
  AlreadyInvitedError,
  AlreadyMemberError,
  EmailNotVerifiedError,
  InvalidInviteeEmailsError,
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
import { InviteMembersUseCase } from './invite-members.use-case.js';

const NOW = new Date('2026-12-10T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

describe('InviteMembersUseCase', () => {
  let invitations: InMemoryInvitationRepository;
  let users: InMemoryUserDirectory;
  let mailer: RecordingInvitationMailer;
  let useCase: InviteMembersUseCase;
  let organizations: InMemoryOrganizationRepository;

  const command = (emails: string[], role: 'admin' | 'member' = 'member') => ({
    organizationId: 'org-1',
    membershipId: 'org-1-owner',
    emails,
    role: role as OrganizationRoles,
  });

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    invitations = new InMemoryInvitationRepository();
    users = new InMemoryUserDirectory();
    mailer = new RecordingInvitationMailer();
    users.add({ id: 'user-1', name: 'Анна', email: 'anna@example.com', locale: 'ru' });
    await organizations.save(anOrganization({ id: 'org-1', name: 'Acme', ownerId: 'user-1' }));
    useCase = new InviteMembersUseCase(
      organizations,
      invitations,
      users,
      new FakeInvitationTokens(),
      new FakeInvitationLinks(),
      mailer,
      new ImmediateUnitOfWork(),
      new FixedClock(NOW),
    );
  });

  it('creates a pending invitation for a lowercased address with a 7 day term', async () => {
    const [view] = await useCase.execute(command(['Vera@Example.com'], 'member'));

    expect(view?.invitation).toMatchObject({
      email: 'vera@example.com',
      role: 'member',
      organizationId: 'org-1',
      invitedBy: 'user-1',
    });
    expect(view?.status).toBe(InvitationStatuses.Pending);
    expect(view?.invitation.expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    expect(view?.invitedByName).toBe('Анна');
  });

  it('queues the invitation mail with the link made from the stored token seal', async () => {
    const [view] = await useCase.execute(command(['vera@example.com']));
    const tokens = new FakeInvitationTokens();
    const token = tokens.tokenFor(view!.invitation.id, view!.invitation.tokenNonce);

    expect(mailer.mails).toEqual([
      {
        to: 'vera@example.com',
        inviterName: 'Анна',
        organizationName: 'Acme',
        url: `https://takt.test/invite/${token}`,
        locale: 'ru',
      },
    ]);
    expect(view!.invitation.tokenHash).toBe(tokens.hash(token));
  });

  it('creates one invitation and one mail per different address', async () => {
    const views = await useCase.execute(
      command(['vera@example.com', 'gleb@example.com', 'VERA@example.com']),
    );

    expect(views.map((view) => view.invitation.email)).toEqual([
      'vera@example.com',
      'gleb@example.com',
    ]);
    expect(invitations.all()).toHaveLength(2);
    expect(mailer.mails.map((mail) => mail.to)).toEqual(['vera@example.com', 'gleb@example.com']);
  });

  it('rejects an empty list', async () => {
    await expect(useCase.execute(command([]))).rejects.toThrow(InvalidInviteeEmailsError);
  });

  it('refuses an inviter whose email is not confirmed and creates nothing', async () => {
    users.add({ id: 'user-2', email: 'boris@example.com', emailVerified: false });
    await organizations.save(anOrganization({ id: 'org-2', slug: 'second', ownerId: 'user-2' }));

    await expect(
      useCase.execute({
        ...command(['vera@example.com']),
        organizationId: 'org-2',
        membershipId: 'org-2-owner',
      }),
    ).rejects.toThrow(EmailNotVerifiedError);
    expect(invitations.all()).toHaveLength(0);
    expect(mailer.mails).toHaveLength(0);
  });

  describe('addresses that are members already', () => {
    beforeEach(async () => {
      users.add({ id: 'user-vera', name: 'Вера', email: 'vera@example.com' });
      await organizations.save(
        anOrganization({
          id: 'org-1',
          ownerId: 'user-1',
          extraMemberships: [
            Membership.restore({
              id: 'm-vera',
              userId: 'user-vera',
              role: OrganizationRoles.Member,
              status: MembershipStatuses.Active,
              joinedAt: NOW,
              removedAt: null,
              lastVisitedAt: null,
            }),
          ],
        }),
      );
    });

    it('rejects the whole request, names the member and creates no invitation for the others', async () => {
      const error = await useCase
        .execute(command(['vera@example.com', 'gleb@example.com']))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AlreadyMemberError);
      expect((error as AlreadyMemberError).emails).toEqual(['vera@example.com']);
      expect(invitations.all()).toHaveLength(0);
      expect(mailer.mails).toHaveLength(0);
    });

    it('does not count a removed membership', async () => {
      const org = (await organizations.findById('org-1'))!;
      org.removeMember(org.membershipById('org-1-owner')!, org.membershipById('m-vera')!, NOW);
      await organizations.save(org);

      await expect(useCase.execute(command(['vera@example.com']))).resolves.toHaveLength(1);
    });
  });

  describe('addresses with an invitation', () => {
    const existing = (email: string, ageMs: number) =>
      Invitation.send(
        {
          id: `old-${email}`,
          organizationId: 'org-1',
          email,
          role: OrganizationRoles.Member,
          invitedBy: 'user-1',
        },
        { hash: `h-${email}`, nonce: `n-${email}` },
        new Date(NOW.getTime() - ageMs),
      );

    it('rejects the request and names the address with a pending invitation', async () => {
      await invitations.save(existing('vera@example.com', DAY));

      const error = await useCase
        .execute(command(['gleb@example.com', 'vera@example.com']))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AlreadyInvitedError);
      expect((error as AlreadyInvitedError).emails).toEqual(['vera@example.com']);
      expect(invitations.all()).toHaveLength(1);
      expect(mailer.mails).toHaveLength(0);
    });

    it('invites again when the old invitation is expired and stores it as expired', async () => {
      await invitations.save(existing('vera@example.com', 8 * DAY));

      const [view] = await useCase.execute(command(['vera@example.com']));

      expect(view?.status).toBe(InvitationStatuses.Pending);
      const old = await invitations.findById('old-vera@example.com');
      expect(old?.status).toBe(InvitationStatuses.Expired);
      expect(mailer.mails).toHaveLength(1);
    });

    it('invites again when the old invitation is revoked', async () => {
      const revoked = existing('vera@example.com', DAY);
      revoked.revoke(NOW);
      await invitations.save(revoked);

      await expect(useCase.execute(command(['vera@example.com']))).resolves.toHaveLength(1);
    });
  });

  describe('language of the mail', () => {
    it('is the language of the inviter when no user has the address', async () => {
      users.add({ id: 'user-1b', name: 'Anna', email: 'anna.en@example.com', locale: 'en' });
      await organizations.save(
        anOrganization({ id: 'org-en', slug: 'acme-en', name: 'Acme', ownerId: 'user-1b' }),
      );

      await useCase.execute({
        ...command(['vera@example.com']),
        organizationId: 'org-en',
        membershipId: 'org-en-owner',
      });

      expect(mailer.mails[0]?.locale).toBe('en');
    });

    it('is the language of the recipient when the address has an account', async () => {
      users.add({ id: 'user-gleb', email: 'gleb@example.com', locale: 'en' });

      await useCase.execute(command(['gleb@example.com']));

      expect(mailer.mails[0]?.locale).toBe('en');
    });
  });
});
