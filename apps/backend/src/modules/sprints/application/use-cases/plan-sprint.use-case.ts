import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { SprintName } from '../../domain/sprint-name.js';
import { SprintPeriod } from '../../domain/sprint-period.js';
import { Sprint } from '../../domain/sprint.js';
import { SprintNumberSequence } from '../ports/sprint-number-sequence.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface PlanSprintCommand {
  organizationId: string;
  projectId: string;
  name: string;
  /** Day in the form YYYY-MM-DD. */
  startDate: string;
  /** Day in the form YYYY-MM-DD. */
  endDate: string;
}

/** Creates a planned sprint in a project. */
@Injectable()
export class PlanSprintUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly sequence: SprintNumberSequence,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws InvalidSprintNameError when the name is empty or too long
   * @throws InvalidCalendarDateError when a date does not exist
   * @throws SprintEndsBeforeStartError when the end is before the start
   */
  async execute(command: PlanSprintCommand): Promise<Sprint> {
    const name = SprintName.of(command.name);
    const period = new SprintPeriod(
      CalendarDate.parse(command.startDate),
      CalendarDate.parse(command.endDate),
    );
    return this.unitOfWork.run(async () => {
      const number = await this.sequence.next(command.organizationId, command.projectId);
      const sprint = Sprint.plan({
        id: newId(),
        organizationId: command.organizationId,
        projectId: command.projectId,
        number,
        name,
        period,
      });
      await this.sprints.add(sprint);
      return sprint;
    });
  }
}
