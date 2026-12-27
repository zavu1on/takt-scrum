import { Injectable } from '@nestjs/common';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface ListStartedSprintsCommand {
  projectId: string;
}

/** Lists the sprints that have a burndown: the active one, then the completed ones. */
@Injectable()
export class ListStartedSprintsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  /** @returns the active sprint first, then completed sprints from the last completed one */
  async execute({ projectId }: ListStartedSprintsCommand): Promise<Sprint[]> {
    const [active, completed] = await Promise.all([
      this.sprints.listActive([projectId]),
      this.sprints.listCompleted(projectId),
    ]);
    return [...active, ...completed];
  }
}
