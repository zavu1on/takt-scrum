import { Injectable } from '@nestjs/common';
import { ListPlannedSprintsUseCase } from '../../sprints/application/use-cases/list-planned-sprints.use-case.js';
import { GetProjectVelocityUseCase } from '../../sprints/application/use-cases/get-project-velocity.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import {
  BacklogSprints,
  type PlannedSprintView,
  type SprintSummaryView,
} from '../application/ports/backlog-sprints.js';

/** The planned sprints port on the use case that the sprints context owns. */
@Injectable()
export class SprintsBacklogSprints extends BacklogSprints {
  constructor(
    private readonly listPlanned: ListPlannedSprintsUseCase,
    private readonly getSprint: GetSprintUseCase,
    private readonly projectVelocity: GetProjectVelocityUseCase,
  ) {
    super();
  }

  async plannedSprints(projectId: string): Promise<PlannedSprintView[]> {
    const sprints = await this.listPlanned.execute({ projectId });
    return sprints.map((sprint) => ({
      id: sprint.id,
      number: sprint.number,
      name: sprint.name.value,
      status: sprint.status,
      startDate: sprint.period.start.toString(),
      endDate: sprint.period.end.toString(),
    }));
  }

  async findSprint(projectId: string, sprintId: string): Promise<SprintSummaryView | null> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    return sprint === null
      ? null
      : { id: sprint.id, number: sprint.number, name: sprint.name.value, status: sprint.status };
  }

  velocity(projectId: string): Promise<number | null> {
    return this.projectVelocity.execute({ projectId });
  }
}
