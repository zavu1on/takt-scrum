import { describe, expect, it } from 'vitest';
import { Membership } from './membership.js';
import { MembershipStatuses, OrganizationRoles } from './organization-roles.js';
import type { Organization } from './organization.js';
import {
  CannotRemoveSelfError,
  ForbiddenRoleError,
  InvalidTransferTargetError,
  OwnerCannotLeaveError,
  OwnerRoleLockedError,
  RoleNotAssignableError,
} from './organizations.errors.js';
import { anOrganization } from '../testing/organization.factory.js';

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

/** Owner "anna", Admin "boris", Member "vera", removed Member "gleb". */
const aTeam = () =>
  anOrganization({
    memberships: [
      aMember('anna', OrganizationRoles.Owner),
      aMember('boris', OrganizationRoles.Admin),
      aMember('vera', OrganizationRoles.Member),
      aMember('gleb', OrganizationRoles.Member, MembershipStatuses.Removed),
    ],
  });
const who = (organization: Organization, id: string) => {
  const found = organization.memberships.find((member) => member.id === id);
  if (found === undefined) throw new Error(`No membership ${id}`);
  return found;
};

describe('Organization leaving', () => {
  it('lets a Member leave and marks the membership as removed', () => {
    const organization = aTeam();

    organization.leave(who(organization, 'vera'), NOW);

    expect(who(organization, 'vera')).toMatchObject({
      status: MembershipStatuses.Removed,
      removedAt: NOW,
    });
    expect(organization.membershipOf('user-vera')).toBeUndefined();
  });

  it('lets an Admin leave', () => {
    const organization = aTeam();

    organization.leave(who(organization, 'boris'), NOW);

    expect(who(organization, 'boris').status).toBe(MembershipStatuses.Removed);
  });

  it('does not let the Owner leave', () => {
    const organization = aTeam();

    expect(() => organization.leave(who(organization, 'anna'), NOW)).toThrow(OwnerCannotLeaveError);
    expect(who(organization, 'anna').role).toBe(OrganizationRoles.Owner);
  });
});

describe('Organization ownership transfer', () => {
  it('makes the target the Owner and the previous Owner an Admin', () => {
    const organization = aTeam();

    organization.transferOwnership(who(organization, 'anna'), who(organization, 'vera'));

    expect(who(organization, 'vera').role).toBe(OrganizationRoles.Owner);
    expect(who(organization, 'anna').role).toBe(OrganizationRoles.Admin);
    expect(organization.memberships.filter((m) => m.role === OrganizationRoles.Owner)).toHaveLength(
      1,
    );
  });

  it('lets the previous Owner leave after the transfer', () => {
    const organization = aTeam();
    organization.transferOwnership(who(organization, 'anna'), who(organization, 'vera'));

    organization.leave(who(organization, 'anna'), NOW);

    expect(who(organization, 'anna').status).toBe(MembershipStatuses.Removed);
  });

  it('does not transfer the ownership to the Owner themselves', () => {
    const organization = aTeam();

    expect(() =>
      organization.transferOwnership(who(organization, 'anna'), who(organization, 'anna')),
    ).toThrow(InvalidTransferTargetError);
  });

  it('does not transfer the ownership to a removed member', () => {
    const organization = aTeam();

    expect(() =>
      organization.transferOwnership(who(organization, 'anna'), who(organization, 'gleb')),
    ).toThrow(InvalidTransferTargetError);
    expect(who(organization, 'anna').role).toBe(OrganizationRoles.Owner);
  });

  it('does not transfer the ownership to a member of another organization', () => {
    const organization = aTeam();
    const stranger = aMember('stranger', OrganizationRoles.Member);

    expect(() => organization.transferOwnership(who(organization, 'anna'), stranger)).toThrow(
      InvalidTransferTargetError,
    );
  });

  it('does not let an Admin transfer the ownership', () => {
    const organization = aTeam();

    expect(() =>
      organization.transferOwnership(who(organization, 'boris'), who(organization, 'vera')),
    ).toThrow(ForbiddenRoleError);
  });

  it('does not let a Member transfer the ownership', () => {
    const organization = aTeam();

    expect(() =>
      organization.transferOwnership(who(organization, 'vera'), who(organization, 'boris')),
    ).toThrow(ForbiddenRoleError);
  });
});

describe('Organization role change', () => {
  it('lets an Admin promote a Member', () => {
    const organization = aTeam();

    organization.changeRole(
      who(organization, 'boris'),
      who(organization, 'vera'),
      OrganizationRoles.Admin,
    );

    expect(who(organization, 'vera').role).toBe(OrganizationRoles.Admin);
  });

  it('lets the Owner demote an Admin', () => {
    const organization = aTeam();

    organization.changeRole(
      who(organization, 'anna'),
      who(organization, 'boris'),
      OrganizationRoles.Member,
    );

    expect(who(organization, 'boris').role).toBe(OrganizationRoles.Member);
  });

  it('does not let an Admin change the role of the Owner', () => {
    const organization = aTeam();

    expect(() =>
      organization.changeRole(
        who(organization, 'boris'),
        who(organization, 'anna'),
        OrganizationRoles.Member,
      ),
    ).toThrow(ForbiddenRoleError);
    expect(who(organization, 'anna').role).toBe(OrganizationRoles.Owner);
  });

  it.each(['anna', 'boris'])('does not assign the role owner (actor %s)', (actorId) => {
    const organization = aTeam();

    expect(() =>
      organization.changeRole(
        who(organization, actorId),
        who(organization, 'vera'),
        OrganizationRoles.Owner,
      ),
    ).toThrow(RoleNotAssignableError);
    expect(who(organization, 'vera').role).toBe(OrganizationRoles.Member);
  });

  it('does not let the Owner change their own role', () => {
    const organization = aTeam();

    expect(() =>
      organization.changeRole(
        who(organization, 'anna'),
        who(organization, 'anna'),
        OrganizationRoles.Admin,
      ),
    ).toThrow(OwnerRoleLockedError);
    expect(who(organization, 'anna').role).toBe(OrganizationRoles.Owner);
  });

  it('does not let a Member change a role', () => {
    const organization = aTeam();

    expect(() =>
      organization.changeRole(
        who(organization, 'vera'),
        who(organization, 'boris'),
        OrganizationRoles.Member,
      ),
    ).toThrow(ForbiddenRoleError);
  });
});

describe('Organization member removal', () => {
  it('lets the Owner remove a member and records the time', () => {
    const organization = aTeam();

    organization.removeMember(who(organization, 'anna'), who(organization, 'vera'), NOW);

    expect(who(organization, 'vera')).toMatchObject({
      status: MembershipStatuses.Removed,
      removedAt: NOW,
    });
  });

  it('lets an Admin remove a Member', () => {
    const organization = aTeam();

    organization.removeMember(who(organization, 'boris'), who(organization, 'vera'), NOW);

    expect(who(organization, 'vera').status).toBe(MembershipStatuses.Removed);
  });

  it('does not let an Admin remove the Owner', () => {
    const organization = aTeam();

    expect(() =>
      organization.removeMember(who(organization, 'boris'), who(organization, 'anna'), NOW),
    ).toThrow(ForbiddenRoleError);
    expect(who(organization, 'anna').status).toBe(MembershipStatuses.Active);
  });

  it.each(['anna', 'boris'])('does not let %s remove their own membership', (id) => {
    const organization = aTeam();

    expect(() =>
      organization.removeMember(who(organization, id), who(organization, id), NOW),
    ).toThrow(CannotRemoveSelfError);
  });

  it('does not let a Member remove another member', () => {
    const organization = aTeam();

    expect(() =>
      organization.removeMember(who(organization, 'vera'), who(organization, 'boris'), NOW),
    ).toThrow(ForbiddenRoleError);
  });
});

describe('Organization admission', () => {
  it('adds a new active member with the given role', () => {
    const organization = aTeam();

    const admitted = organization.admit('user-new', 'new', OrganizationRoles.Admin, NOW);

    expect(admitted).toMatchObject({
      id: 'new',
      userId: 'user-new',
      role: OrganizationRoles.Admin,
    });
    expect(organization.membershipOf('user-new')).toBe(admitted);
  });

  it('restores a removed membership with the new role instead of adding a second one', () => {
    const organization = aTeam();

    const admitted = organization.admit('user-gleb', 'other-id', OrganizationRoles.Admin, NOW);

    expect(admitted).toMatchObject({
      id: 'gleb',
      status: MembershipStatuses.Active,
      role: OrganizationRoles.Admin,
      removedAt: null,
    });
    expect(organization.memberships.filter((member) => member.userId === 'user-gleb')).toHaveLength(
      1,
    );
  });

  it('does not duplicate or change an active membership', () => {
    const organization = aTeam();

    const admitted = organization.admit('user-vera', 'other-id', OrganizationRoles.Admin, NOW);

    expect(admitted.role).toBe(OrganizationRoles.Member);
    expect(organization.memberships).toHaveLength(4);
  });
});
