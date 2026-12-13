import { describe, expect, it } from 'vitest';
import { InvitationStatuses } from './invitation-statuses.js';
import { Invitation } from './invitation.js';
import {
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotPendingError,
} from './organizations.errors.js';
import { OrganizationRoles } from './organization-roles.js';

const SENT = new Date('2026-12-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(SENT.getTime() + offsetMs);
const seal = (name: string) => ({ hash: `hash-${name}`, nonce: `nonce-${name}` });

const aPendingInvitation = () =>
  Invitation.send(
    {
      id: 'inv-1',
      organizationId: 'org-1',
      email: 'vera@example.com',
      role: OrganizationRoles.Member,
      invitedBy: 'user-anna',
    },
    seal('first'),
    SENT,
  );

describe('Invitation', () => {
  describe('sending', () => {
    it('is pending and expires 7 days after it is sent', () => {
      const invitation = aPendingInvitation();

      expect(invitation.status).toBe(InvitationStatuses.Pending);
      expect(invitation.sentAt).toEqual(SENT);
      expect(invitation.expiresAt).toEqual(at(7 * DAY));
      expect(invitation.respondedAt).toBeNull();
    });

    it('stores the email in lower case', () => {
      const invitation = Invitation.send(
        {
          id: 'inv-2',
          organizationId: 'org-1',
          email: 'Vera@Example.COM',
          role: OrganizationRoles.Admin,
          invitedBy: 'user-anna',
        },
        seal('first'),
        SENT,
      );

      expect(invitation.email).toBe('vera@example.com');
    });
  });

  describe('expiry', () => {
    it('is pending until the expiry time', () => {
      expect(aPendingInvitation().statusAt(at(7 * DAY - 1))).toBe(InvitationStatuses.Pending);
    });

    it('is expired from the expiry time on', () => {
      expect(aPendingInvitation().statusAt(at(7 * DAY))).toBe(InvitationStatuses.Expired);
      expect(aPendingInvitation().statusAt(at(7 * DAY + 60_000))).toBe(InvitationStatuses.Expired);
    });

    it('keeps a stored status other than pending whatever the time is', () => {
      const revoked = aPendingInvitation();
      revoked.revoke(at(DAY));

      expect(revoked.statusAt(at(30 * DAY))).toBe(InvitationStatuses.Revoked);
    });

    it('is stored as expired after expire() once the time has passed', () => {
      const invitation = aPendingInvitation();

      invitation.expire(at(8 * DAY));

      expect(invitation.status).toBe(InvitationStatuses.Expired);
    });

    it('stays pending after expire() before the expiry time', () => {
      const invitation = aPendingInvitation();

      invitation.expire(at(DAY));

      expect(invitation.status).toBe(InvitationStatuses.Pending);
    });
  });

  describe('accepting', () => {
    it('becomes accepted for the invited email', () => {
      const invitation = aPendingInvitation();

      invitation.accept('vera@example.com', at(DAY));

      expect(invitation.status).toBe(InvitationStatuses.Accepted);
      expect(invitation.respondedAt).toEqual(at(DAY));
    });

    it('compares the email without regard to case', () => {
      const invitation = aPendingInvitation();

      expect(() => invitation.accept('VERA@Example.com', at(DAY))).not.toThrow();
    });

    it('fails with INVITATION_EXPIRED after the expiry time', () => {
      expect(() => aPendingInvitation().accept('vera@example.com', at(8 * DAY))).toThrow(
        InvitationExpiredError,
      );
    });

    it('fails with INVITATION_EMAIL_MISMATCH for another email', () => {
      expect(() => aPendingInvitation().accept('gleb@example.com', at(DAY))).toThrow(
        InvitationEmailMismatchError,
      );
    });

    it('fails with INVITATION_NOT_PENDING when it is already answered', () => {
      const invitation = aPendingInvitation();
      invitation.accept('vera@example.com', at(DAY));

      expect(() => invitation.accept('vera@example.com', at(DAY))).toThrow(
        InvitationNotPendingError,
      );
    });
  });

  describe('declining', () => {
    it('becomes declined for the invited email', () => {
      const invitation = aPendingInvitation();

      invitation.decline('Vera@example.com', at(DAY));

      expect(invitation.status).toBe(InvitationStatuses.Declined);
      expect(invitation.respondedAt).toEqual(at(DAY));
    });

    it('fails with INVITATION_EXPIRED after the expiry time', () => {
      expect(() => aPendingInvitation().decline('vera@example.com', at(8 * DAY))).toThrow(
        InvitationExpiredError,
      );
    });

    it('fails with INVITATION_EMAIL_MISMATCH for another email', () => {
      expect(() => aPendingInvitation().decline('gleb@example.com', at(DAY))).toThrow(
        InvitationEmailMismatchError,
      );
    });
  });

  describe('revoking', () => {
    it('becomes revoked', () => {
      const invitation = aPendingInvitation();

      invitation.revoke(at(DAY));

      expect(invitation.status).toBe(InvitationStatuses.Revoked);
    });

    it('fails with INVITATION_NOT_PENDING when it is already revoked', () => {
      const invitation = aPendingInvitation();
      invitation.revoke(at(DAY));

      expect(() => invitation.revoke(at(2 * DAY))).toThrow(InvitationNotPendingError);
    });

    it('fails with INVITATION_NOT_PENDING when it is expired', () => {
      expect(() => aPendingInvitation().revoke(at(8 * DAY))).toThrow(InvitationNotPendingError);
    });
  });

  describe('sending again', () => {
    it('gives an expired invitation a new token and a new 7 day term', () => {
      const invitation = aPendingInvitation();

      invitation.reissue(seal('second'), at(10 * DAY));

      expect(invitation.status).toBe(InvitationStatuses.Pending);
      expect(invitation.sentAt).toEqual(at(10 * DAY));
      expect(invitation.expiresAt).toEqual(at(17 * DAY));
      expect(invitation.tokenHash).toBe('hash-second');
      expect(invitation.tokenNonce).toBe('nonce-second');
    });

    it('extends a pending invitation', () => {
      const invitation = aPendingInvitation();

      invitation.reissue(seal('second'), at(DAY));

      expect(invitation.expiresAt).toEqual(at(8 * DAY));
    });

    it.each(['revoke', 'accept', 'decline'] as const)(
      'fails with INVITATION_NOT_PENDING after the invitation is %s',
      (action) => {
        const invitation = aPendingInvitation();
        if (action === 'revoke') invitation.revoke(at(DAY));
        else invitation[action]('vera@example.com', at(DAY));

        expect(() => invitation.reissue(seal('second'), at(2 * DAY))).toThrow(
          InvitationNotPendingError,
        );
      },
    );
  });
});
