import { Injectable } from '@nestjs/common';
import { REPORT_SPRINT_COUNT, Velocity } from '../../domain/velocity.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface GetVelocityReportCommand {
  projectId: string;
}

/** What the velocity report shows about one completed sprint. */
export interface VelocityReportEntry {
  number: number;
  name: string;
  committedPoints: number;
  completedPoints: number;
}

export interface VelocityReport {
  /** From the sprint completed first to the sprint completed last. */
  sprints: VelocityReportEntry[];
  /** The average completed points of these sprints, not rounded; null without sprints. */
  average: number | null;
}

/** Reads the velocity of a project over its latest completed sprints. */
@Injectable()
export class GetVelocityReportUseCase {
  constructor(private readonly sprints: SprintRepository) {}

  async execute(command: GetVelocityReportCommand): Promise<VelocityReport> {
    const latest = await this.sprints.listRecentCompleted(command.projectId, REPORT_SPRINT_COUNT);
    return {
      sprints: latest.toReversed().map((sprint) => ({
        number: sprint.number,
        name: sprint.name.value,
        committedPoints: sprint.committedPoints ?? 0,
        completedPoints: sprint.completedPoints ?? 0,
      })),
      average: Velocity.of(latest.map((sprint) => sprint.completedPoints)).average,
    };
  }
}
