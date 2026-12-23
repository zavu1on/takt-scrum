import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface ListActiveSprintsCommand {
  projectIds: readonly string[];
}

/** Lists the active sprints of the projects. The caller checks that the user may see them. */
@Injectable()
export class ListActiveSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(command: ListActiveSprintsCommand): Promise<Sprint[]> {
    return this.sprints.listActive(command.projectIds);
  }
}
