import { describe, expect, it } from 'vitest';
import { OrganizationRoles } from './organization-roles.js';
import { Organization } from './organization.js';
import {
  InvalidOrganizationNameError,
  InvalidSlugError,
  SingleOwnerViolationError,
} from './organizations.errors.js';
import { anOrganization } from '../testing/organization.factory.js';
import { Membership } from './membership.js';
import { MembershipStatuses } from './organization-roles.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const found = (overrides: Partial<Parameters<typeof Organization.found>[0]> = {}) =>
  Organization.found(
    {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      timezone: 'Europe/Moscow',
      ownerId: 'user-1',
      ownerMembershipId: 'membership-1',
      ...overrides,
    },
    NOW,
  );

describe('Organization', () => {
  describe('found', () => {
    it('makes the founder the active Owner', () => {
      const organization = found();

      expect(organization.memberships).toHaveLength(1);
      expect(organization.membershipOf('user-1')).toMatchObject({
        role: OrganizationRoles.Owner,
        status: MembershipStatuses.Active,
        joinedAt: NOW,
      });
    });

    it('works Monday to Friday by default', () => {
      expect(found().settings.workingDays.days).toEqual([1, 2, 3, 4, 5]);
    });

    it('lets members create projects by default', () => {
      expect(found().settings.membersCanCreateProjects).toBe(true);
    });

    it('takes the time zone of the founder', () => {
      expect(found({ timezone: 'Asia/Tokyo' }).settings.timezone).toBe('Asia/Tokyo');
    });

    it('starts without a logo and without a deletion mark', () => {
      expect(found()).toMatchObject({ logoId: null, deletedAt: null });
    });

    it('trims the name', () => {
      expect(found({ name: '  Acme  ' }).name.value).toBe('Acme');
    });

    it.each([
      ['one character', 'A'],
      ['65 characters', 'a'.repeat(65)],
      ['only spaces', '   '],
    ])('rejects a name of %s', (_label, name) => {
      expect(() => found({ name })).toThrow(InvalidOrganizationNameError);
    });

    it('rejects a slug with a broken format', () => {
      expect(() => found({ slug: 'Acme' })).toThrow(InvalidSlugError);
    });
  });

  describe('single Owner invariant', () => {
    it('holds for a restored organization with one active Owner', () => {
      expect(() => anOrganization().assertSingleOwner()).not.toThrow();
    });

    it('fails when there is no active Owner', () => {
      const organization = anOrganization({
        memberships: [
          Membership.restore({
            id: 'm1',
            userId: 'u1',
            role: OrganizationRoles.Owner,
            status: MembershipStatuses.Removed,
            joinedAt: NOW,
            removedAt: NOW,
            lastVisitedAt: null,
          }),
        ],
      });

      expect(() => organization.assertSingleOwner()).toThrow(SingleOwnerViolationError);
    });

    it('fails when there are two active Owners', () => {
      const second = Membership.restore({
        id: 'm2',
        userId: 'u2',
        role: OrganizationRoles.Owner,
        status: MembershipStatuses.Active,
        joinedAt: NOW,
        removedAt: null,
        lastVisitedAt: null,
      });

      expect(() => anOrganization({ extraMemberships: [second] }).assertSingleOwner()).toThrow(
        SingleOwnerViolationError,
      );
    });
  });
});
