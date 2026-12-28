import { Injectable } from '@nestjs/common';
import { ListActiveSprintsUseCase } from '../../sprints/application/use-cases/list-active-sprints.use-case.js';
import { ListOpenSprintsUseCase } from '../../sprints/application/use-cases/list-open-sprints.use-case.js';
import { GetProjectVelocityUseCase } from '../../sprints/application/use-cases/get-project-velocity.use-case.js';
import { GetSprintUseCase } from '../../sprints/application/use-cases/get-sprint.use-case.js';
import {
  type ActiveSprintView,
  BacklogSprints,
  type BacklogVelocity,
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
    private readonly listActive: ListActiveSprintsUseCase,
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

  async activeSprints(projectIds: readonly string[]): Promise<ActiveSprintView[]> {
    const sprints = await this.listActive.execute({ projectIds });
    return sprints.map(({ id, number, name }) => ({ id, number, name: name.value }));
  }

  async findSprint(projectId: string, sprintId: string): Promise<SprintSummaryView | null> {
    const sprint = await this.getSprint.execute({ projectId, sprintId });
    return sprint === null
      ? null
      : { id: sprint.id, number: sprint.number, name: sprint.name.value, status: sprint.status };
  }

  async velocity(projectId: string): Promise<BacklogVelocity> {
    const { average, sprintCount } = await this.projectVelocity.execute({ projectId });
    return { average, sprintCount };
  }
}
