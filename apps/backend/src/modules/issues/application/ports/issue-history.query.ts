import type { IssueEvent } from '../../domain/issue-event.js';

/** Read model of the history of an issue. */
export abstract class IssueHistoryQuery {
  /** @returns the events of the issue from the oldest to the newest, by time and then by id */
  abstract listByIssue(issueId: string): Promise<IssueEvent[]>;
}
