import type { ProjectUserState } from '../../domain/project-user-state.js';

/** Storage of the personal marks of members about projects. */
export abstract class ProjectUserStateRepository {
  /** @returns the stored marks of the member, or `null` when the member has none */
  abstract find(projectId: string, membershipId: string): Promise<ProjectUserState | null>;

  /** Inserts the marks or replaces the stored ones of the same project and member. */
  abstract save(state: ProjectUserState): Promise<void>;
}
