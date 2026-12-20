import { Injectable } from '@nestjs/common';
import { averageVelocity, VELOCITY_SPRINT_COUNT } from '../../domain/velocity.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface GetProjectVelocityCommand {
  projectId: string;
}

/** Computes the average velocity of a project over its latest completed sprints. */
@Injectable()
export class GetProjectVelocityUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  /** @returns the average completed points, or null when no sprint is completed */
  async execute(command: GetProjectVelocityCommand): Promise<number | null> {
    const points = await this.sprints.recentCompletedPoints(
      command.projectId,
      VELOCITY_SPRINT_COUNT,
    );
    return averageVelocity(points);
  }
}
