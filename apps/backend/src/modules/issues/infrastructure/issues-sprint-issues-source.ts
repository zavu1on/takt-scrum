import { Injectable } from '@nestjs/common';
import type {
  SprintIssuesSource,
  SprintIssueView,
} from '../../sprints/application/sprint-issues-gateway.js';
import { IssueRepository } from '../application/ports/issue.repository.js';
import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
} from '../application/ports/sprint-issues.query.js';

/** Gives the sprints context the backlog lock and the issues of its sprints. */
@Injectable()
export class IssuesSprintIssuesSource implements SprintIssuesSource {
  constructor(
    private readonly issues: IssueRepository,
    private readonly query: SprintIssuesQuery,
  ) {}

  lockBacklog(projectId: string): Promise<void> {
    return this.issues.lockBacklog(projectId);
  }

  listIssues(projectId: string, sprintId: string): Promise<SprintIssueView[]> {
    return this.issues.listSprintIssues(projectId, sprintId);
  }

  progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]> {
    return this.query.progressIssues(projectId, sprintId);
  }

  issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]> {
    return this.query.issueRefs(projectId, issueIds);
  }
}
