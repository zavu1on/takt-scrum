import { describe, expect, it } from 'vitest';
import { Membership } from './membership.js';
import { MembershipStatuses, OrganizationRoles } from './organization-roles.js';
import {
  ForbiddenRoleError,
  InvalidOrganizationNameError,
  InvalidSlugError,
} from './organizations.errors.js';
import { InvalidWorkingDaysError } from '../../../shared/domain/calendar.errors.js';
import { anOrganization } from '../testing/organization.factory.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const member = (userId: string, role: OrganizationRoles) =>
  Membership.restore({
    id: `membership-${userId}`,
    userId,
    role,
    status: MembershipStatuses.Active,
    joinedAt: NOW,
    removedAt: null,
    lastVisitedAt: null,
  });

const anAcme = () =>
  anOrganization({
    ownerId: 'owner',
    extraMemberships: [
      member('admin', OrganizationRoles.Admin),
      member('boris', OrganizationRoles.Member),
    ],
  });

describe('Organization settings', () => {
  describe.each([
    ['Owner', 'owner'],
    ['Admin', 'admin'],
  ])('as %s', (_role, userId) => {
    it('renames the organization and trims the name', () => {
      const organization = anAcme();

      organization.rename(organization.membershipOf(userId)!, '  Acme Inc  ');

      expect(organization.name.value).toBe('Acme Inc');
    });

    it('changes the slug', () => {
      const organization = anAcme();

      organization.changeSlug(organization.membershipOf(userId)!, 'acme-inc');

      expect(organization.slug.value).toBe('acme-inc');
    });

    it('changes the time zone, the working days and the project flag', () => {
      const organization = anAcme();

      organization.changeSettings(organization.membershipOf(userId)!, {
        timezone: 'Asia/Tokyo',
        workingDays: [4, 1, 2, 3],
        membersCanCreateProjects: false,
      });

      expect(organization.settings.timezone).toBe('Asia/Tokyo');
      expect(organization.settings.workingDays.days).toEqual([1, 2, 3, 4]);
      expect(organization.settings.membersCanCreateProjects).toBe(false);
    });
  });

  it('keeps the settings that the change does not mention', () => {
    const organization = anAcme();

    organization.changeSettings(organization.membershipOf('owner')!, { timezone: 'Asia/Tokyo' });

    expect(organization.settings.workingDays.days).toEqual([1, 2, 3, 4, 5]);
    expect(organization.settings.membersCanCreateProjects).toBe(true);
  });

  it('does not let a Member rename the organization', () => {
    const organization = anAcme();

    expect(() => organization.rename(organization.membershipOf('boris')!, 'Hacked')).toThrow(
      ForbiddenRoleError,
    );
    expect(organization.name.value).toBe('Acme');
  });

  it('does not let a Member change the slug', () => {
    const organization = anAcme();

    expect(() => organization.changeSlug(organization.membershipOf('boris')!, 'hacked')).toThrow(
      ForbiddenRoleError,
    );
  });

  it('does not let a Member change the settings', () => {
    const organization = anAcme();

    expect(() =>
      organization.changeSettings(organization.membershipOf('boris')!, { timezone: 'Asia/Tokyo' }),
    ).toThrow(ForbiddenRoleError);
  });

  it('rejects empty working days and leaves the settings unchanged', () => {
    const organization = anAcme();

    expect(() =>
      organization.changeSettings(organization.membershipOf('owner')!, { workingDays: [] }),
    ).toThrow(InvalidWorkingDaysError);
    expect(organization.settings.workingDays.days).toEqual([1, 2, 3, 4, 5]);
  });

  it('rejects a name that is too short', () => {
    const organization = anAcme();

    expect(() => organization.rename(organization.membershipOf('owner')!, 'A')).toThrow(
      InvalidOrganizationNameError,
    );
  });

  it('rejects a slug with a broken format', () => {
    const organization = anAcme();

    expect(() => organization.changeSlug(organization.membershipOf('owner')!, 'Ac')).toThrow(
      InvalidSlugError,
    );
    expect(organization.slug.value).toBe('acme');
  });
});

describe('Organization visit', () => {
  it('remembers when a member opened the organization', () => {
    const organization = anAcme();

    organization.recordVisit(organization.membershipOf('boris')!, NOW);

    expect(organization.membershipOf('boris')!.lastVisitedAt).toEqual(NOW);
    expect(organization.membershipOf('admin')!.lastVisitedAt).toBeNull();
  });

  it('keeps only the latest visit', () => {
    const organization = anAcme();
    const later = new Date('2026-12-13T10:00:00Z');

    organization.recordVisit(organization.membershipOf('boris')!, NOW);
    organization.recordVisit(organization.membershipOf('boris')!, later);

    expect(organization.membershipOf('boris')!.lastVisitedAt).toEqual(later);
  });
});

describe('Organization logo', () => {
  it('replaces the logo and returns the previous logo id', () => {
    const organization = anOrganization({ ownerId: 'owner', logoId: 'old' });

    const previous = organization.replaceLogo(organization.membershipOf('owner')!, 'new');

    expect(previous).toBe('old');
    expect(organization.logoId).toBe('new');
  });

  it('returns no previous logo when there was none', () => {
    const organization = anOrganization({ ownerId: 'owner' });

    expect(organization.replaceLogo(organization.membershipOf('owner')!, 'new')).toBeNull();
  });

  it('removes the logo and returns its id', () => {
    const organization = anOrganization({ ownerId: 'owner', logoId: 'old' });

    const previous = organization.removeLogo(organization.membershipOf('owner')!);

    expect(previous).toBe('old');
    expect(organization.logoId).toBeNull();
  });

  it('does not let a Member replace or remove the logo', () => {
    const organization = anAcme();
    const boris = organization.membershipOf('boris')!;

    expect(() => organization.replaceLogo(boris, 'new')).toThrow(ForbiddenRoleError);
    expect(() => organization.removeLogo(boris)).toThrow(ForbiddenRoleError);
  });
});
