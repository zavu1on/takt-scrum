import { Injectable } from '@nestjs/common';
import { SprintProgress } from '../../domain/sprint-progress.js';
import {
  type ReportedIssue,
  SprintReport,
  type SprintReportPoints,
} from '../../domain/sprint-report.js';
import type { SprintScopeChange } from '../../domain/sprint-scope-change.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { SprintScopeRepository } from '../ports/sprint-scope.repository.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { type SprintIssueRef, SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { type SprintScopeLogEntry, SprintScopeLogReader } from '../sprint-scope-log-reader.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';

export interface GetSprintOverviewCommand {
  projectId: string;
  number: number;
}

/** The report of a completed sprint with the number and the title of its issues. */
export interface SprintOverviewReport {
  points: SprintReportPoints;
  /** By the number of the issue. */
  issues: (ReportedIssue & { issue: SprintIssueRef })[];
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
  /** Null unless the sprint is completed. */
  report: SprintOverviewReport | null;
}

/** Reads one sprint of a project for its page. Takes no locks, because it only shows data. */
@Injectable()
export class GetSprintOverviewUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly velocity: GetProjectVelocityUseCase,
    private readonly issues: SprintIssuesGateway,
    private readonly scopeLog: SprintScopeLogReader,
    private readonly scope: SprintScopeRepository,
  ) {}

  /** @throws SprintNotFoundError when the project has no sprint with the number */
  async execute(command: GetSprintOverviewCommand): Promise<SprintOverview> {
    const sprint = await this.sprints.findByNumber(command.projectId, command.number);
    if (sprint === null) {
      throw new SprintNotFoundError(`The project has no sprint ${command.number}`);
    }
    const velocity = await this.velocity.execute({ projectId: command.projectId });
    const scopeChanges = await this.scopeLog.read(sprint.projectId, sprint.id);
    return {
      sprint,
      velocity: velocity.average,
      velocitySprints: velocity.sprintCount,
      progress: await this.progressOf(sprint),
      scopeChanges,
      report: await this.reportOf(
        sprint,
        scopeChanges.map((entry) => entry.change),
      ),
    };
  }

  /** A completion takes the open issues away, so a completed sprint would look almost done. */
  private async progressOf(sprint: Sprint): Promise<SprintProgress | null> {
    if (sprint.status === SprintStatuses.Completed) {
      return null;
    }
    return SprintProgress.of(await this.issues.progressIssues(sprint.projectId, sprint.id));
  }

  /** Only a completed sprint has outcomes in its records. */
  private async reportOf(
    sprint: Sprint,
    changes: readonly SprintScopeChange[],
  ): Promise<SprintOverviewReport | null> {
    if (sprint.status !== SprintStatuses.Completed) {
      return null;
    }
    const report = SprintReport.of({ items: await this.scope.listItems(sprint.id), changes });
    const refs = await this.issues.issueRefs(
      sprint.projectId,
      report.issues.map((issue) => issue.issueId),
    );
    const byId = new Map(refs.map((ref) => [ref.id, ref]));
    // The database keeps the issue of a record: issues are only soft deleted.
    const issues = report.issues.map((reported) => ({
      ...reported,
      issue: byId.get(reported.issueId)!,
    }));
    return {
      points: report.points,
      issues: issues.toSorted((a, b) => a.issue.number - b.issue.number),
    };
  }
}
