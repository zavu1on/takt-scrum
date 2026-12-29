import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
  type SprintStatusHistoryView,
  type SprintWorkHistoryView,
  type SprintWorkView,
} from '../application/ports/sprint-issues.query.js';
import { IssueFields } from '../domain/issue-change.js';
import { IssueStatuses } from '../domain/issue-enums.js';
import {
  IssueBlockedEvent,
  IssueEventValueChange,
  IssueUnblockedEvent,
  IssueUpdatedEvent,
} from '../domain/issue-event.js';
import type { BlockEvent, StatusChange } from '../domain/issue-work-history.js';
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

  workHistories(projectId: string, issueIds: readonly string[]): Promise<SprintWorkHistoryView[]> {
    return Promise.resolve(
      this.issues
        .allInProject(projectId)
        .filter((issue) => issueIds.includes(issue.id))
        .map((issue) => ({
          id: issue.id,
          number: issue.number,
          title: issue.title.value,
          deleted: issue.deletedAt !== null,
          status: issue.status,
          statusChanges: this.statusEventsOf(issue.id),
          blockEvents: this.blockEventsOf(issue.id),
        })),
    );
  }

  private statusChangesOf(issueId: string): SprintStatusHistoryView['changes'] {
    return this.statusEventsOf(issueId).map(({ at, from, to }) => ({
      at,
      wasDone: from === IssueStatuses.Done,
      isDone: to === IssueStatuses.Done,
    }));
  }

  private statusEventsOf(issueId: string): StatusChange[] {
    return this.activity.all().flatMap((event) => {
      if (event.issueId !== issueId || !(event instanceof IssueUpdatedEvent)) return [];
      const { change } = event;
      if (!(change instanceof IssueEventValueChange) || change.field !== IssueFields.Status) {
        return [];
      }
      const { from, to } = change;
      return { at: event.occurredAt, from: from as IssueStatuses, to: to as IssueStatuses };
    });
  }

  private blockEventsOf(issueId: string): BlockEvent[] {
    return this.activity.all().flatMap((event) => {
      if (event.issueId !== issueId) return [];
      if (event instanceof IssueBlockedEvent) return { at: event.occurredAt, blocked: true };
      if (event instanceof IssueUnblockedEvent) return { at: event.occurredAt, blocked: false };
      return [];
    });
  }

  private inSprint(projectId: string, sprintId: string) {
    return this.issues.inProject(projectId).filter((issue) => issue.sprintId === sprintId);
  }
}
