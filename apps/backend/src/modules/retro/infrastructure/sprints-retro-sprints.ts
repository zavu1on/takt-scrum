import { Injectable } from '@nestjs/common';
import { FindSprintByNumberUseCase } from '../../sprints/application/use-cases/find-sprint-by-number.use-case.js';
import { SprintStatuses } from '../../sprints/domain/sprint-statuses.js';
import { RetroSprints } from '../application/ports/retro-sprints.js';
import { RetroSprint } from '../domain/retro-sprint.js';

/** Reads a sprint through the sprints context. */
@Injectable()
export class SprintsRetroSprints extends RetroSprints {
  constructor(private readonly findSprint: FindSprintByNumberUseCase) {
    super();
  }

  async findByNumber(projectId: string, number: number): Promise<RetroSprint | null> {
    const sprint = await this.findSprint.execute({ projectId, number });
    if (sprint === null) return null;
    return new RetroSprint(
      sprint.id,
      sprint.number,
      sprint.name.value,
      sprint.status === SprintStatuses.Completed,
    );
  }
}
