import { describe, expect, it } from 'vitest';
import { anOrganization } from '../testing/organization.factory.js';
import { Membership } from './membership.js';
import { MembershipStatuses, OrganizationRoles } from './organization-roles.js';
import { OwnerHasMembersError } from './organizations.errors.js';

const NOW = new Date('2026-12-12T10:00:00Z');

const aMember = (id: string, role: OrganizationRoles, status = MembershipStatuses.Active) =>
  Membership.restore({
    id,
    userId: `user-${id}`,
    role,
    status,
    joinedAt: new Date('2026-12-02T09:00:00Z'),
    removedAt: status === MembershipStatuses.Removed ? new Date('2026-12-05T09:00:00Z') : null,
    lastVisitedAt: null,
  });

const withMembers = (...members: Membership[]) => anOrganization({ memberships: members });

describe('Organization account departure', () => {
  describe('hasBlockingOwner', () => {
    it('blocks an Owner while other members are active', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('boris', OrganizationRoles.Member),
      );

      expect(organization.hasBlockingOwner('user-anna')).toBe(true);
    });

    it('does not block an Owner who is the only active member', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('gleb', OrganizationRoles.Member, MembershipStatuses.Removed),
      );

      expect(organization.hasBlockingOwner('user-anna')).toBe(false);
    });

    it('does not block an Admin or a Member', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('boris', OrganizationRoles.Admin),
        aMember('vera', OrganizationRoles.Member),
      );

      expect(organization.hasBlockingOwner('user-boris')).toBe(false);
      expect(organization.hasBlockingOwner('user-vera')).toBe(false);
    });

    it('does not block a user who is not in the organization', () => {
      expect(withMembers(aMember('anna', OrganizationRoles.Owner)).hasBlockingOwner('x')).toBe(
        false,
      );
    });

    it('does not block an Owner of a deleted organization', () => {
      const organization = anOrganization({
        deletedAt: new Date('2026-12-10T10:00:00Z'),
        memberships: [
          aMember('anna', OrganizationRoles.Owner),
          aMember('boris', OrganizationRoles.Member),
        ],
      });

      expect(organization.hasBlockingOwner('user-anna')).toBe(false);
    });
  });

  describe('departAccount', () => {
    it('marks the organization deleted when the user is its only active member', () => {
      const organization = withMembers(aMember('anna', OrganizationRoles.Owner));

      organization.departAccount('user-anna', NOW);

      expect(organization.deletedAt).toEqual(NOW);
    });

    it('keeps the slug of the deleted organization', () => {
      const organization = anOrganization({ slug: 'solo' });

      organization.departAccount('user-1', NOW);

      expect(organization.slug.value).toBe('solo');
    });

    it('moves the membership of a Member to removed', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('vera', OrganizationRoles.Member),
      );

      organization.departAccount('user-vera', NOW);

      expect(organization.membershipOf('user-vera')).toBeUndefined();
      expect(organization.memberships.find((member) => member.id === 'vera')).toMatchObject({
        status: MembershipStatuses.Removed,
        removedAt: NOW,
      });
      expect(organization.deletedAt).toBeNull();
    });

    it('moves the membership of an Admin to removed', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('boris', OrganizationRoles.Admin),
      );

      organization.departAccount('user-boris', NOW);

      expect(organization.membershipOf('user-boris')).toBeUndefined();
      expect(organization.membershipOf('user-anna')).toBeDefined();
    });

    it('refuses an Owner while other members are active', () => {
      const organization = withMembers(
        aMember('anna', OrganizationRoles.Owner),
        aMember('boris', OrganizationRoles.Member),
      );

      expect(() => organization.departAccount('user-anna', NOW)).toThrow(OwnerHasMembersError);
      expect(organization.deletedAt).toBeNull();
      expect(organization.membershipOf('user-anna')).toBeDefined();
    });

    it('does nothing for a user without an active membership', () => {
      const organization = withMembers(aMember('anna', OrganizationRoles.Owner));

      organization.departAccount('user-nobody', NOW);

      expect(organization.deletedAt).toBeNull();
    });
  });
});
