import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { SprintGoal } from '../../domain/sprint-goal.js';
import { SprintPeriod } from '../../domain/sprint-period.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { Clock } from '../ports/clock.js';
import { ProjectLock } from '../ports/project-lock.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';

export interface StartSprintCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
  goal: string;
  /** Day in the form YYYY-MM-DD. */
  startDate: string;
  /** Day in the form YYYY-MM-DD. */
  endDate: string;
}

/** Starts a planned sprint of a project and records what it commits to. */
@Injectable()
export class StartSprintUseCase {
  constructor(
    private readonly projects: ProjectLock,
    private readonly sprints: SprintRepository,
    private readonly issues: SprintIssuesGateway,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * The locks are taken in the order "project, backlog, sprint, issues" of the rule in `CLAUDE.md`:
   * - the project first, because removing a member locks it and then the issues of that member in
   *   another order than the start does;
   * - the backlog and the sprint, so a start and a move of the same project queue up.
   * @throws InvalidSprintGoalError when the goal is empty or too long
   * @throws InvalidCalendarDateError when a date does not exist
   * @throws SprintEndsBeforeStartError when the end is before the start
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotPlannedError when the sprint is not planned
   * @throws ActiveSprintExistsError when another sprint of the project is active
   * @throws SprintHasNoIssuesError when the sprint has no issues that are not deleted
   */
  async execute(command: StartSprintCommand): Promise<Sprint> {
    const goal = SprintGoal.create(command.goal);
    const period = new SprintPeriod(
      CalendarDate.parse(command.startDate),
      CalendarDate.parse(command.endDate),
    );
    return this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      await this.issues.lockBacklog(command.projectId);
      const sprint = await this.sprints.findInProjectForUpdate(command.projectId, command.sprintId);
      if (sprint === null) {
        throw new SprintNotFoundError('The project has no such sprint');
      }
      const projectHasActiveSprint = await this.sprints.hasActive(command.projectId);
      const issues = await this.issues.listIssues(command.projectId, command.sprintId);
      const commitment = sprint.start({
        goal,
        period,
        issues,
        projectHasActiveSprint,
        at: this.clock.now(),
      });
      await this.sprints.saveStart(sprint, commitment);
      return sprint;
    });
  }
}
