import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface FindSprintByNumberCommand {
  projectId: string;
  number: number;
}

/** Finds a sprint of a project by the number of its address. It checks no rights. */
@Injectable()
export class FindSprintByNumberUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  /** @returns the sprint, or null when the project has no such sprint */
  execute(command: FindSprintByNumberCommand): Promise<Sprint | null> {
    return this.sprints.findByNumber(command.projectId, command.number);
  }
}
