import { Injectable } from '@nestjs/common';
import { ListOpenSprintsUseCase } from '../../sprints/application/use-cases/list-open-sprints.use-case.js';
import { GetProjectVelocityUseCase } from '../../sprints/application/use-cases/get-project-velocity.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import {
  BacklogSprints,
  type OpenSprintView,
  type SprintSummaryView,
} from '../application/ports/backlog-sprints.js';

/** The open sprints port on the use case that the sprints context owns. */
@Injectable()
export class SprintsBacklogSprints extends BacklogSprints {
  constructor(
    private readonly listOpen: ListOpenSprintsUseCase,
    private readonly getSprint: GetSprintUseCase,
    private readonly projectVelocity: GetProjectVelocityUseCase,
  ) {
    super();
  }

  async openSprints(projectId: string): Promise<OpenSprintView[]> {
    const sprints = await this.listOpen.execute({ projectId });
    return sprints.map((sprint) => ({
      id: sprint.id,
      number: sprint.number,
      name: sprint.name.value,
      status: sprint.status,
      goal: sprint.goal?.value ?? null,
      committedPoints: sprint.committedPoints,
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
