import type {
  Membership as MembershipRow,
  Organization as OrganizationRow,
} from '../../../generated/prisma/client.js';
import { Membership } from '../domain/membership.js';
import { OrganizationName } from '../domain/organization-name.js';
import { MembershipStatuses, OrganizationRoles } from '../domain/organization-roles.js';
import { OrganizationSettings } from '../domain/organization-settings.js';
import { Organization } from '../domain/organization.js';
import { Slug } from '../domain/slug.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';

export type OrganizationWithMemberships = OrganizationRow & { memberships: MembershipRow[] };

/** Converts between database rows and the `Organization` aggregate. */
export const organizationMapper = {
  toDomain(row: OrganizationWithMemberships): Organization {
    return Organization.restore({
      id: row.id,
      name: OrganizationName.restore(row.name),
      slug: Slug.restore(row.slug),
      logoId: row.logoId,
      settings: new OrganizationSettings(
        row.timezone,
        WorkingDays.fromMask(row.workingDays),
        row.membersCanCreateProjects,
      ),
      deletedAt: row.deletedAt,
      createdAt: row.createdAt,
      memberships: row.memberships.map((member) =>
        Membership.restore({
          id: member.id,
          userId: member.userId,
          // The Prisma enums and the domain enums hold the same literal values.
          role: member.role as OrganizationRoles,
          status: member.status as MembershipStatuses,
          joinedAt: member.joinedAt,
          removedAt: member.removedAt,
          lastVisitedAt: member.lastVisitedAt,
        }),
      ),
    });
  },

  toOrganizationColumns(organization: Organization) {
    return {
      name: organization.name.value,
      slug: organization.slug.value,
      logoId: organization.logoId,
      timezone: organization.settings.timezone,
      workingDays: organization.settings.workingDays.toMask(),
      membersCanCreateProjects: organization.settings.membersCanCreateProjects,
      deletedAt: organization.deletedAt,
    };
  },

  toMembershipColumns(member: Membership) {
    return {
      userId: member.userId,
      role: member.role,
      status: member.status,
      joinedAt: member.joinedAt,
      removedAt: member.removedAt,
      lastVisitedAt: member.lastVisitedAt,
    };
  },
};
