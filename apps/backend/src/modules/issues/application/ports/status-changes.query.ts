import type { IssueStatuses } from '../../domain/issue-enums.js';

/** One status change of an issue, with the number, title and status that the issue has now. */
export interface StatusChange {
  /** The id of the history event. Ids grow in the order of saving. */
  id: string;
  issueId: string;
  number: number;
  title: string;
  status: IssueStatuses;
  occurredAt: Date;
}

/** Read model of the status changes in the issue history. */
export abstract class StatusChangesQuery {
  /**
   * @returns the status changes that the actor made to not deleted issues of the project at or after
   *   `from` and before `to`, in no particular order
   */
  abstract byActor(
    projectId: string,
    actorUserId: string,
    from: Date,
    to: Date,
  ): Promise<StatusChange[]>;
}
