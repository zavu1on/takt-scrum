import { Injectable } from '@nestjs/common';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import { ListSprintStaysUseCase } from '../../sprints/application/use-cases/list-sprint-stays.use-case.js';
import { type ReplaySprint, ReplaySprints } from '../application/ports/replay-sprints.js';

/** Reads the facts of a completed sprint through the sprints context. */
@Injectable()
export class SprintsReplaySprints extends ReplaySprints {
  constructor(
    private readonly getSprint: GetSprintUseCase,
    private readonly listStays: ListSprintStaysUseCase,
  ) {
    super();
  }

  async find(projectId: string, sprintId: string): Promise<ReplaySprint> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    // The caller has found the sprint as completed, and the completion saves both times.
    if (!sprint?.startedAt || !sprint.completedAt) {
      throw new Error(`Completed sprint without the time of its start or completion: ${sprintId}`);
    }
    const { period, startedAt, completedAt, finalPulse } = sprint;
    return {
      period,
      startedAt,
      completedAt,
      finalPulse: finalPulse && { score: finalPulse.score, zone: finalPulse.zone },
      stays: await this.listStays.execute({ sprintId, startedAt, completedAt }),
    };
  }
}
