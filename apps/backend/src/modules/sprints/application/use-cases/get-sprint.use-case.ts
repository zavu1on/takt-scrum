import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface GetSprintCommand {
  projectId: string;
  sprintId: string;
}

/** Finds a sprint of a project. */
@Injectable()
export class GetSprintUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  /** @returns the sprint, or null when the project has no such sprint */
  execute(command: GetSprintCommand): Promise<Sprint | null> {
    return this.sprints.findInProject(command.projectId, command.sprintId);
  }
}
