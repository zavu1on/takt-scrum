import { Injectable } from '@nestjs/common';
import { Velocity, VELOCITY_SPRINT_COUNT } from '../../domain/velocity.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface GetProjectVelocityCommand {
  projectId: string;
}

/** Computes the average velocity of a project over its latest completed sprints. */
@Injectable()
export class GetProjectVelocityUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  /** @returns the velocity of the project; its average is null when no sprint is completed */
  async execute(command: GetProjectVelocityCommand): Promise<Velocity> {
    const sprints = await this.sprints.listRecentCompleted(
      command.projectId,
      VELOCITY_SPRINT_COUNT,
    );
    return Velocity.of(sprints.map((sprint) => sprint.completedPoints));
  }
}
