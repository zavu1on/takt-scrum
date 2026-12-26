import { Injectable } from '@nestjs/common';
import { type SprintNumberAndName, SprintRepository } from '../ports/sprint.repository.js';

export interface FindSprintRefsCommand {
  organizationId: string;
  sprintIds: readonly string[];
}

/**
 * Names sprints for another context. It checks no rights, so the caller passes only ids of sprints
 * the user can see. Unknown sprints are left out.
 */
@Injectable()
export class FindSprintRefsUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  execute(command: FindSprintRefsCommand): Promise<SprintNumberAndName[]> {
    return this.sprints.findRefs(command.organizationId, command.sprintIds);
  }
}
