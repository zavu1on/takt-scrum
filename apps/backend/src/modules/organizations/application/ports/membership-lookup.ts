import type { OrganizationRoles } from '../../domain/organization-roles.js';

/** The active membership of a user in an organization that is not deleted. */
export interface ActiveMembership {
  organizationId: string;
  membershipId: string;
  role: OrganizationRoles;
}

/** Fast check of access to an organization, used by the guard of every organization route. */
export abstract class MembershipLookup {
  /**
   * @returns the membership, or `null` when the organization is unknown or deleted,
   * or when the user has no active membership in it
   */
  abstract findActive(organizationId: string, userId: string): Promise<ActiveMembership | null>;
}
