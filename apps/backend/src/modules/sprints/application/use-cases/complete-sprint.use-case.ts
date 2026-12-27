import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import type { SprintPulseReading } from '../../domain/sprint-pulse-reading.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { Clock } from '../ports/clock.js';
import { ProjectLock } from '../ports/project-lock.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintPulseGateway } from '../sprint-pulse-gateway.js';
import { GetSprintDefaultsUseCase } from './get-sprint-defaults.use-case.js';
import { PlanSprintUseCase } from './plan-sprint.use-case.js';

/** Where the open issues of the completed sprint go. */
export type OpenIssuesTarget =
  | { openIssuesTo: 'backlog' }
  | { openIssuesTo: 'next_sprint'; newSprintName: string };

export type CompleteSprintCommand = {
  organizationId: string;
  /** The membership of the current user: the dates of a new sprint use its time zone. */
  membershipId: string;
  projectId: string;
  /** The Pulse finds the participants of the sprint by it. */
  projectKey: string;
  sprintLengthDays: number;
  sprintId: string;
} & OpenIssuesTarget;

/** Completes the active sprint of a project and moves its open issues. */
@Injectable()
export class CompleteSprintUseCase {
  constructor(
    private readonly projects: ProjectLock,
    private readonly sprints: SprintRepository,
    private readonly issues: SprintIssuesGateway,
    private readonly pulses: SprintPulseGateway,
    private readonly getDefaults: GetSprintDefaultsUseCase,
    private readonly planSprint: PlanSprintUseCase,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * The locks are taken in the order "project, backlog, sprint, issues":
   * - the project first, because a new sprint refers to it and removing a member locks it;
   * - the backlog, as the start and the moves of issues do;
   * - the sprint and then its issues, so a parallel change of an issue is either seen or waits.
   *
   * The final Pulse is measured after the issues are locked, so it sees the same state of them as
   * the completed points, and before the open issues leave the sprint. It only reads. When it fails,
   * the whole completion fails.
   * @throws SprintNotFoundError when the project has no such sprint
   * @throws SprintNotActiveError when the sprint is not active
   * @throws InvalidSprintNameError when the name of a new sprint is empty or too long
   */
  async execute(command: CompleteSprintCommand): Promise<Sprint> {
    return this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      await this.issues.lockBacklog(command.projectId);
      const sprint = await this.sprints.findInProjectForUpdate(command.projectId, command.sprintId);
      if (sprint === null) {
        throw new SprintNotFoundError('The project has no such sprint');
      }
      const issues = await this.issues.listIssues(command.projectId, command.sprintId);
      sprint.assertCompletable();
      const pulse = await this.finalPulse(command);
      const completion = sprint.complete({ issues, pulse, at: this.clock.now() });
      await this.sprints.saveCompletion(sprint, completion);
      // Without open issues there is nothing to move, so no sprint is created.
      if (completion.openIssueIds.length > 0) {
        const targetId =
          command.openIssuesTo === 'backlog'
            ? null
            : await this.nextSprintId(command, command.newSprintName);
        await this.issues.carryOver(command.projectId, completion.openIssueIds, targetId);
      }
      return sprint;
    });
  }

  private async finalPulse(command: CompleteSprintCommand): Promise<SprintPulseReading> {
    const { organizationId, projectId, projectKey, sprintId } = command;
    const pulses = await this.pulses.measure({
      organizationId,
      sprints: [{ sprintId, projectId, projectKey }],
    });
    const pulse = pulses.get(sprintId);
    // The sprint is locked and active here, so a missing reading is a bug.
    if (pulse === undefined) throw new Error(`No Pulse of the active sprint ${sprintId}`);
    return pulse;
  }

  /** @returns the id of the first planned sprint, or of a new one when the project has none */
  private async nextSprintId(command: CompleteSprintCommand, newName: string): Promise<string> {
    const open = await this.sprints.listOpen(command.projectId);
    const planned = open.find((sprint) => sprint.status === SprintStatuses.Planned);
    if (planned !== undefined) return planned.id;
    const { period } = await this.getDefaults.execute(command);
    const created = await this.planSprint.execute({
      organizationId: command.organizationId,
      projectId: command.projectId,
      name: newName,
      startDate: period.start.toString(),
      endDate: period.end.toString(),
    });
    return created.id;
  }
}
