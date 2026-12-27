import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
  type SprintStatusHistoryView,
  type SprintWorkView,
} from '../application/ports/sprint-issues.query.js';
import { IssueFields } from '../domain/issue-change.js';
import { IssueStatuses } from '../domain/issue-enums.js';
import { IssueEventValueChange, IssueUpdatedEvent } from '../domain/issue-event.js';
import { InMemoryIssueActivityLog } from './in-memory-issue-activity.log.js';
import type { InMemoryIssueRepository } from './in-memory-issue.repository.js';

/** Fake of the sprint issues read model over the fake repository. */
export class InMemorySprintIssuesQuery extends SprintIssuesQuery {
  constructor(
    private readonly issues: InMemoryIssueRepository,
    private readonly activity = new InMemoryIssueActivityLog(),
  ) {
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

  statusHistories(
    projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintStatusHistoryView[]> {
    return Promise.resolve(
      this.issues
        .allInProject(projectId)
        .filter((issue) => issueIds.includes(issue.id))
        .map((issue) => ({
          issueId: issue.id,
          done: issue.status === IssueStatuses.Done,
          changes: this.statusChangesOf(issue.id),
        })),
    );
  }

  private statusChangesOf(issueId: string): SprintStatusHistoryView['changes'] {
    return this.activity.all().flatMap((event) => {
      if (event.issueId !== issueId || !(event instanceof IssueUpdatedEvent)) return [];
      const { change } = event;
      if (!(change instanceof IssueEventValueChange) || change.field !== IssueFields.Status) {
        return [];
      }
      return {
        at: event.occurredAt,
        wasDone: change.from === IssueStatuses.Done,
        isDone: change.to === IssueStatuses.Done,
      };
    });
  }

  private inSprint(projectId: string, sprintId: string) {
    return this.issues.inProject(projectId).filter((issue) => issue.sprintId === sprintId);
  }
}
