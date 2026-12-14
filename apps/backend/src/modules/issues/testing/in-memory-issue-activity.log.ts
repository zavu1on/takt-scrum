import { IssueActivityLog } from '../application/ports/issue-activity-log.js';
import type { IssueEvent } from '../domain/issue-event.js';

/** Fake of the activity log for unit tests. It keeps the events in the order they were appended. */
export class InMemoryIssueActivityLog extends IssueActivityLog {
  private readonly events: IssueEvent[] = [];

  append(events: readonly IssueEvent[]): Promise<void> {
    this.events.push(...events);
    return Promise.resolve();
  }

  all(): readonly IssueEvent[] {
    return this.events;
  }
}
