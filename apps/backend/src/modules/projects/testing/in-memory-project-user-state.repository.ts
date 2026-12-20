import { ProjectUserStateRepository } from '../application/ports/project-user-state.repository.js';
import { ProjectUserState } from '../domain/project-user-state.js';

/** Fake of the user state port for unit tests. */
export class InMemoryProjectUserStateRepository extends ProjectUserStateRepository {
  private readonly states = new Map<string, ProjectUserState>();

  find(projectId: string, membershipId: string): Promise<ProjectUserState | null> {
    return Promise.resolve(this.states.get(`${projectId}:${membershipId}`) ?? null);
  }

  saveFavorite(state: ProjectUserState): Promise<void> {
    return this.merge(state, { favoritedAt: state.favoritedAt });
  }

  saveOpening(state: ProjectUserState): Promise<void> {
    return this.merge(state, { lastOpenedAt: state.lastOpenedAt });
  }

  private merge(
    state: ProjectUserState,
    change: { favoritedAt: Date | null } | { lastOpenedAt: Date | null },
  ): Promise<void> {
    const current = this.states.get(`${state.projectId}:${state.membershipId}`);
    this.states.set(
      `${state.projectId}:${state.membershipId}`,
      ProjectUserState.restore({
        projectId: state.projectId,
        membershipId: state.membershipId,
        favoritedAt: current?.favoritedAt ?? null,
        lastOpenedAt: current?.lastOpenedAt ?? null,
        ...change,
      }),
    );
    return Promise.resolve();
  }
}
