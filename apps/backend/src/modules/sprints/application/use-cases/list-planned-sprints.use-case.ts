import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface ListPlannedSprintsCommand {
  projectId: string;
}

/** Lists the planned sprints of a project by start date and number. */
@Injectable()
export class ListPlannedSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(command: ListPlannedSprintsCommand): Promise<Sprint[]> {
    return this.sprints.listPlanned(command.projectId);
  }
}
