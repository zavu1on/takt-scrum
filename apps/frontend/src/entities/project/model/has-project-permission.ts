import type { ProjectPermission, ProjectResponse } from '@takt/contracts';

/**
 * Tells whether the current user may do an action in the project. Permissions come only from the server.
 * @param project The loaded project, or `undefined` while it loads: nothing is allowed then.
 */
export function hasProjectPermission(
  project: Pick<ProjectResponse, 'access'> | undefined,
  permission: ProjectPermission,
): boolean {
  return project?.access.permissions.includes(permission) ?? false;
}
