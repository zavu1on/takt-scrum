import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface ListOpenSprintsCommand {
  projectId: string;
}

/** Lists the open (active and planned) sprints, the active one first, of a project by start date and number. */
@Injectable()
export class ListOpenSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(command: ListOpenSprintsCommand): Promise<Sprint[]> {
    return this.sprints.listOpen(command.projectId);
  }
}
