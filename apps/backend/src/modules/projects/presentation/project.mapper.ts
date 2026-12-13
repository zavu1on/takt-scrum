import {
  type ProjectResponse,
  type ProjectSummary,
  projectResponseSchema,
  projectSummarySchema,
} from '@takt/contracts';
import type { ProjectListItem } from '../application/ports/project-list.query.js';
import type { Project } from '../domain/project.js';
import type { ProjectUserState } from '../domain/project-user-state.js';

/**
 * Builds the project body for the member whose marks are given.
 * @param state the personal marks of the member; a new project has none, so they are empty
 */
export function toProjectResponse(
  project: Project,
  membershipId: string,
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
