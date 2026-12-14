import { IssueHistoryQuery } from '../application/ports/issue-history.query.js';
import type { IssueEvent } from '../domain/issue-event.js';
import type { InMemoryIssueActivityLog } from './in-memory-issue-activity.log.js';

/** Fake of the history read model for unit tests. It reads what the in-memory log holds. */
export class InMemoryIssueHistoryQuery extends IssueHistoryQuery {
  constructor(private readonly log: InMemoryIssueActivityLog) {
    super();
  }

  listByIssue(issueId: string): Promise<IssueEvent[]> {
    const events = this.log
      .all()
      .filter((event) => event.issueId === issueId)
      .toSorted(
        (a, b) =>
          a.occurredAt.getTime() - b.occurredAt.getTime() ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    return Promise.resolve(events);
  }
}
