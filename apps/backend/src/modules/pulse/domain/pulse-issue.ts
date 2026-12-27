export enum PulseIssueStatuses {
  Backlog = 'backlog',
  Todo = 'todo',
  InProgress = 'in_progress',
  Review = 'review',
  Done = 'done',
}

/** An issue that is in the sprint now and is not deleted, as the Pulse needs it. */
export interface PulseIssue {
  id: string;
  /** The number of the issue in its project, the second part of its key. */
  number: number;
  title: string;
  storyPoints: number | null;
  status: PulseIssueStatuses;
  assigneeId: string | null;
  blocked: boolean;
  /** Not moved for too long; the threshold belongs to the issues context. */
  stale: boolean;
}
