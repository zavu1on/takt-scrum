import type { AccessOrganizationRoles } from '../../domain/project-access.js';

/** An active member of an organization with the user data that the project member list shows. */
export interface OrganizationMemberInfo {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  organizationRole: AccessOrganizationRoles;
}

/** Read access to the active members of an organization, owned by the organizations context. */
export abstract class OrganizationMemberDirectory {
  /**
   * @param actorMembershipId the active membership of the user who asks
   * @returns the active members of the organization, removed ones are not listed
   */
  abstract listActive(
    organizationId: string,
    actorMembershipId: string,
  ): Promise<OrganizationMemberInfo[]>;

  /**
   * Like `listActive`, for a reader that has no membership to check: the caller has checked the
   * access, or it is the system itself.
   */
  abstract listAllActive(organizationId: string): Promise<OrganizationMemberInfo[]>;

  /** @returns the id of the active membership of the user in the organization, or `null` */
  abstract findActiveMembershipId(organizationId: string, userId: string): Promise<string | null>;
}
