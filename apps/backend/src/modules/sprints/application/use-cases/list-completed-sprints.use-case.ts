import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface ListCompletedSprintsCommand {
  projectId: string;
}

/** Lists the completed sprints of a project, the latest completed one first. */
@Injectable()
export class ListCompletedSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(command: ListCompletedSprintsCommand): Promise<Sprint[]> {
    return this.sprints.listCompleted(command.projectId);
  }
}
