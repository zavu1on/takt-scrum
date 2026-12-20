import { Injectable } from '@nestjs/common';
import { ListPlannedSprintsUseCase } from '../../sprints/application/use-cases/list-planned-sprints.use-case.js';
import { BacklogSprints, type PlannedSprintView } from '../application/ports/backlog-sprints.js';

/** The planned sprints port on the use case that the sprints context owns. */
@Injectable()
export class SprintsBacklogSprints extends BacklogSprints {
  constructor(private readonly listPlanned: ListPlannedSprintsUseCase) {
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
}
