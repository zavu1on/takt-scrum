import { ProjectUserStateRepository } from '../application/ports/project-user-state.repository.js';
import type { ProjectUserState } from '../domain/project-user-state.js';

/** Fake of the user state port for unit tests. */
export class InMemoryProjectUserStateRepository extends ProjectUserStateRepository {
  private readonly states = new Map<string, ProjectUserState>();

  find(projectId: string, membershipId: string): Promise<ProjectUserState | null> {
    return Promise.resolve(this.states.get(`${projectId}:${membershipId}`) ?? null);
  }

  save(state: ProjectUserState): Promise<void> {
    this.states.set(`${state.projectId}:${state.membershipId}`, state);
    return Promise.resolve();
  }
}
