import { Injectable } from '@nestjs/common';
import { SprintProgress } from '../../domain/sprint-progress.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { type SprintScopeLogEntry, SprintScopeLogReader } from '../sprint-scope-log-reader.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';

export interface GetSprintOverviewCommand {
  projectId: string;
  number: number;
}

/** Everything that the page of a sprint shows. */
export interface SprintOverview {
  sprint: Sprint;
  velocity: number | null;
  /** How many completed sprints the velocity covers. */
  velocitySprints: number;
  progress: SprintProgress | null;
  /** From the newest entry to the oldest. */
  scopeChanges: SprintScopeLogEntry[];
}

/** Reads one sprint of a project for its page. Takes no locks, because it only shows data. */
@Injectable()
export class GetSprintOverviewUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly velocity: GetProjectVelocityUseCase,
    private readonly issues: SprintIssuesGateway,
    private readonly scopeLog: SprintScopeLogReader,
  ) {}

  /** @throws SprintNotFoundError when the project has no sprint with the number */
  async execute(command: GetSprintOverviewCommand): Promise<SprintOverview> {
    const sprint = await this.sprints.findByNumber(command.projectId, command.number);
    if (sprint === null) {
      throw new SprintNotFoundError(`The project has no sprint ${command.number}`);
    }
    const velocity = await this.velocity.execute({ projectId: command.projectId });
    return {
      sprint,
      velocity: velocity.average,
      velocitySprints: velocity.sprintCount,
      progress: await this.progressOf(sprint),
      scopeChanges: await this.scopeLog.read(sprint.projectId, sprint.id),
    };
  }

  /** A completion takes the open issues away, so a completed sprint would look almost done. */
  private async progressOf(sprint: Sprint): Promise<SprintProgress | null> {
    if (sprint.status === SprintStatuses.Completed) {
      return null;
    }
    return SprintProgress.of(await this.issues.progressIssues(sprint.projectId, sprint.id));
  }
}
