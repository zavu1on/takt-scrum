import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
  type SprintWorkView,
} from '../application/ports/sprint-issues.query.js';
import { IssueStatuses } from '../domain/issue-enums.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';

/** Fake of the sprint issues read model over the fake repository. */
export class InMemorySprintIssuesQuery extends SprintIssuesQuery {
  constructor(private readonly issues: InMemoryIssueRepository) {
    super();
  }

  progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]> {
    return Promise.resolve(
      this.inSprint(projectId, sprintId).map((issue) => ({
        storyPoints: issue.storyPoints?.value ?? null,
        done: issue.status === IssueStatuses.Done,
      })),
    );
  }

  workIssues(projectId: string, sprintId: string): Promise<SprintWorkView[]> {
    return Promise.resolve(
      this.inSprint(projectId, sprintId).map((issue) => ({
        id: issue.id,
        number: issue.number,
        title: issue.title.value,
        storyPoints: issue.storyPoints?.value ?? null,
        status: issue.status,
        assigneeId: issue.assigneeId,
        blocked: issue.blocker !== null,
        statusChangedAt: issue.statusChangedAt,
      })),
    );
  }

  /** The fake does not read deleted issues, so no unit test can name them. */
  issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]> {
    return Promise.resolve(
      this.issues
        .inProject(projectId)
        .filter((issue) => issueIds.includes(issue.id))
        .map((issue) => ({
          id: issue.id,
          number: issue.number,
          title: issue.title.value,
          deleted: false,
        })),
    );
  }

  private inSprint(projectId: string, sprintId: string) {
    return this.issues.inProject(projectId).filter((issue) => issue.sprintId === sprintId);
  }
}
