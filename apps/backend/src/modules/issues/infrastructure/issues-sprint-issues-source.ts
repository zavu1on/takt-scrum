import { Injectable } from '@nestjs/common';
import type {
  SprintIssuesSource,
  SprintIssueView,
} from '../../sprints/application/sprint-issues-gateway.js';
import { IssueRepository } from '../application/ports/issue.repository.js';

/** Gives the sprints context the backlog lock and the issues of a sprint. */
@Injectable()
export class IssuesSprintIssuesSource implements SprintIssuesSource {
  constructor(private readonly issues: IssueRepository) {}

  lockBacklog(projectId: string): Promise<void> {
    return this.issues.lockBacklog(projectId);
  }

  listIssues(projectId: string, sprintId: string): Promise<SprintIssueView[]> {
    return this.issues.listSprintIssues(projectId, sprintId);
  }
}
