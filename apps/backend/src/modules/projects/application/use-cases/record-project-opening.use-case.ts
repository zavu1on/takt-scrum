import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { ProjectUserStateRepository } from '../ports/project-user-state.repository.js';
import { ProjectRepository } from '../ports/project.repository.js';
import {
  type ProjectUserStateCommand,
  loadProjectUserState,
} from './project-user-state-command.js';

/** Remembers that the member has opened a project just now. */
@Injectable()
export class RecordProjectOpeningUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly states: ProjectUserStateRepository,
    private readonly clock: Clock,
  ) {}

  /** @throws ProjectNotFoundError when the organization has no project with the key */
  async execute(command: ProjectUserStateCommand): Promise<void> {
    const state = await loadProjectUserState(this.projects, this.states, command);
    state.recordOpening(this.clock.now());
    await this.states.saveOpening(state);
  }
}
