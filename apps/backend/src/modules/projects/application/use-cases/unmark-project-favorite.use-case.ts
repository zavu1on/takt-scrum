import { Injectable } from '@nestjs/common';
import { ProjectUserStateRepository } from '../ports/project-user-state.repository.js';
import { ProjectRepository } from '../ports/project.repository.js';
import {
  type ProjectUserStateCommand,
  loadProjectUserState,
} from './project-user-state-command.js';

/** Removes the favorite mark of the member from a project. */
@Injectable()
export class UnmarkProjectFavoriteUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly states: ProjectUserStateRepository,
  ) {}

  /** @throws ProjectNotFoundError when the organization has no project with the key */
  async execute(command: ProjectUserStateCommand): Promise<void> {
    const state = await loadProjectUserState(this.projects, this.states, command);
    state.unmarkFavorite();
    await this.states.saveFavorite(state);
  }
}
