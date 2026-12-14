import type { IssueEvent } from '../../domain/issue-event.js';

/** Writes the events of issues. Inside `UnitOfWork.run` the events belong to the same transaction. */
export abstract class IssueActivityLog {
  /** Saves the events in the given order. */
  abstract append(events: readonly IssueEvent[]): Promise<void>;
}
