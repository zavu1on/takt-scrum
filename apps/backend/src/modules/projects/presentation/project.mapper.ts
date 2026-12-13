import {
  type ProjectMemberResponse,
  type ProjectResponse,
  type ProjectSummary,
  projectMemberResponseSchema,
  projectResponseSchema,
  projectSummarySchema,
} from '@takt/contracts';
import type { ProjectMemberView } from '../application/use-cases/project-member-view.js';
import type { ProjectListItem } from '../application/ports/project-list.query.js';
import type { ProjectAccess } from '../domain/project-access.js';
import type { Project } from '../domain/project.js';
import type { ProjectUserState } from '../domain/project-user-state.js';

/**
 * Builds the project body for the member whose marks are given.
 * @param access what the member may do in the project, computed by the domain
 * @param state the personal marks of the member; a new project has none, so they are empty
 */
export function toProjectResponse(
  project: Project,
  membershipId: string,
  access: ProjectAccess,
  state?: ProjectUserState,
): ProjectResponse {
  const myRole = project.members.find((member) => member.membershipId === membershipId)?.role;
  return projectResponseSchema.parse({
    id: project.id,
    key: project.key.value,
    name: project.name.value,
    description: project.description?.value ?? null,
    defaultSprintDays: project.sprintLength.days,
    createdAt: project.createdAt.toISOString(),
    archivedAt: project.archivedAt?.toISOString() ?? null,
    isFavorite: state?.isFavorite ?? false,
    lastOpenedAt: state?.lastOpenedAt?.toISOString() ?? null,
    myRole: myRole ?? null,
    access: {
      role: access.role,
      scrumRole: access.scrumRole,
      permissions: access.permissions,
    },
  });
}

/** Builds one element of the project list. */
export function toProjectSummary(item: ProjectListItem): ProjectSummary {
  return projectSummarySchema.parse({
    id: item.id,
    key: item.key,
    name: item.name,
    description: item.description,
    defaultSprintDays: item.sprintLength,
    createdAt: item.createdAt.toISOString(),
    archivedAt: item.archivedAt?.toISOString() ?? null,
    isFavorite: item.isFavorite,
    lastOpenedAt: item.lastOpenedAt?.toISOString() ?? null,
  });
}

export function toProjectMemberResponse({
  member,
  info,
}: ProjectMemberView): ProjectMemberResponse {
  return projectMemberResponseSchema.parse({
    membershipId: member.membershipId,
    userId: info.userId,
    name: info.name,
    email: info.email,
    avatarUrl: info.avatarUrl,
    role: member.role,
    scrumRole: member.scrumRole,
    addedAt: member.addedAt.toISOString(),
  });
}
