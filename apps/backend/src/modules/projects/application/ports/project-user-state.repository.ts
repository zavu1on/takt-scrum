import type { ProjectUserState } from '../../domain/project-user-state.js';

/** Storage of the personal marks of members about projects. */
export abstract class ProjectUserStateRepository {
  /** @returns the stored marks of the member, or `null` when the member has none */
  abstract find(projectId: string, membershipId: string): Promise<ProjectUserState | null>;

  /**
   * Stores only the favorite mark of the state, so a concurrent change of the opening time is kept.
   * Creates the row when the member has none.
   */
  abstract saveFavorite(state: ProjectUserState): Promise<void>;

  /**
   * Stores only the opening time of the state, so a concurrent change of the favorite mark is kept.
   * Creates the row when the member has none.
   */
  abstract saveOpening(state: ProjectUserState): Promise<void>;
}
