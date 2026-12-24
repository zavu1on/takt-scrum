/** The fields every scope command of an active sprint carries. */
export interface SprintScopeCommandBase {
  organizationId: string;
  projectId: string;
  sprintId: string;
  issueId: string;
  actorUserId: string;
  at: Date;
}

export interface IssueAddedCommand extends SprintScopeCommandBase {
  /** The estimate of the issue now. */
  points: number | null;
}

export interface IssueRemovedCommand extends SprintScopeCommandBase {
  /** The estimate of the issue now. */
  points: number | null;
}

export interface EstimateChangedCommand extends SprintScopeCommandBase {
  from: number | null;
  to: number | null;
}

/**
 * The scope of the active sprint, written by the sprints context. Callers use it inside their own
 * transaction and only for an active sprint.
 */
export abstract class SprintScope {
  abstract issueAdded(command: IssueAddedCommand): Promise<void>;

  abstract issueRemoved(command: IssueRemovedCommand): Promise<void>;

  abstract estimateChanged(command: EstimateChangedCommand): Promise<void>;
}
