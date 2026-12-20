import type { OrganizationRole } from '@takt/contracts';

/**
 * Owners and admins always create projects. A member does it only when the organization allows it.
 * @param membersCanCreateProjects The «Участники могут создавать проекты» flag of the organization.
 */
export function canCreateProjects(
  role: OrganizationRole,
  membersCanCreateProjects: boolean,
): boolean {
  return role !== 'member' || membersCanCreateProjects;
}
