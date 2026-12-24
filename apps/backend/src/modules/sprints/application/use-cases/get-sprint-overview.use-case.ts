import { Injectable } from '@nestjs/common';
import { SprintProgress } from '../../domain/sprint-progress.js';
import type { SprintScopeChange } from '../../domain/sprint-scope-change.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';
import { type SprintUser, SprintUserDirectory } from '../ports/sprint-user-directory.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { type SprintIssueRef, SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';

export interface GetSprintOverviewCommand {
  projectId: string;
  number: number;
}

/** One entry of the scope log with its issue and its author. */
export interface SprintScopeLogEntry {
  change: SprintScopeChange;
  issue: SprintIssueRef;
  /** Null when the account of the author is deleted. */
  actor: SprintUser | null;
}

/** Everything that the page of a sprint shows. */
export interface SprintOverview {
  sprint: Sprint;
  velocity: number | null;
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
    private readonly scope: SprintScopeRepository,
    private readonly users: SprintUserDirectory,
  ) {}

  /** @throws SprintNotFoundError when the project has no sprint with the number */
  async execute(command: GetSprintOverviewCommand): Promise<SprintOverview> {
    const sprint = await this.sprints.findByNumber(command.projectId, command.number);
    if (sprint === null) {
      throw new SprintNotFoundError(`The project has no sprint ${command.number}`);
    }
    return {
      sprint,
      velocity: await this.velocity.execute({ projectId: command.projectId }),
      progress: await this.progressOf(sprint),
      scopeChanges: await this.scopeLogOf(sprint),
    };
  }

  /** A completion takes the open issues away, so a completed sprint would look almost done. */
  private async progressOf(sprint: Sprint): Promise<SprintProgress | null> {
    if (sprint.status === SprintStatuses.Completed) {
      return null;
    }
    return SprintProgress.of(await this.issues.progressIssues(sprint.projectId, sprint.id));
  }

  private async scopeLogOf(sprint: Sprint): Promise<SprintScopeLogEntry[]> {
    const changes = await this.scope.listChanges(sprint.id);
    const [refs, users] = await Promise.all([
      this.issues.issueRefs(sprint.projectId, [...new Set(changes.map((c) => c.issueId))]),
      this.users.findByIds([...new Set(changes.map((c) => c.actorId))]),
    ]);
    const issues = new Map(refs.map((ref) => [ref.id, ref]));
    const actors = new Map(users.map((user) => [user.userId, user]));
    return changes.map((change) => ({
      change,
      // The database keeps the issue of an entry: issues are only soft deleted.
      issue: issues.get(change.issueId)!,
      actor: actors.get(change.actorId) ?? null,
    }));
  }
}
