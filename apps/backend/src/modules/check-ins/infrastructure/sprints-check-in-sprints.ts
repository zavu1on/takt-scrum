import { Injectable } from '@nestjs/common';
import { ListActiveSprintsUseCase } from '../../sprints/application/use-cases/list-active-sprints.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import { SprintStatuses } from '../../sprints/domain/sprint-statuses.js';
import {
  CheckInSprints,
  type CheckInSprint,
  type ProjectCheckInSprint,
} from '../application/ports/check-in-sprints.js';

/** Reads a sprint through the sprints context. */
@Injectable()
export class SprintsCheckInSprints extends CheckInSprints {
  constructor(
    private readonly getSprint: GetSprintUseCase,
    private readonly listActiveSprints: ListActiveSprintsUseCase,
  ) {
    super();
  }

  async find(projectId: string, sprintId: string): Promise<CheckInSprint | null> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    return sprint === null
      ? null
      : { id: sprint.id, isActive: sprint.status === SprintStatuses.Active };
  }

  async listActive(projectIds: readonly string[]): Promise<ProjectCheckInSprint[]> {
    const sprints = await this.listActiveSprints.execute({ projectIds });
    return sprints.map(({ id, projectId }) => ({ id, projectId, isActive: true }));
  }
}
