import { OrganizationRoles } from '../../organizations/domain/organization-roles.js';
import { AccessOrganizationRoles } from '../domain/project-access.js';

const ACCESS_ROLES: Record<OrganizationRoles, AccessOrganizationRoles> = {
  [OrganizationRoles.Owner]: AccessOrganizationRoles.Owner,
  [OrganizationRoles.Admin]: AccessOrganizationRoles.Admin,
  [OrganizationRoles.Member]: AccessOrganizationRoles.Member,
};

/** Translates the organization role into the copy that the projects domain uses. */
export function toAccessOrganizationRole(role: OrganizationRoles): AccessOrganizationRoles {
  return ACCESS_ROLES[role];
}
