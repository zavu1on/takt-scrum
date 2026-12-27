export enum IssueTypes {
  Epic = 'epic',
  Story = 'story',
  Task = 'task',
  Bug = 'bug',
}

export enum IssueStatuses {
  Backlog = 'backlog',
  Todo = 'todo',
  InProgress = 'in_progress',
  Review = 'review',
  Done = 'done',
}

/** The statuses of the board columns: every status but backlog. */
export type BoardStatus =
  | IssueStatuses.Todo
  | IssueStatuses.InProgress
  | IssueStatuses.Review
  | IssueStatuses.Done;

export enum IssuePriorities {
  Urgent = 'urgent',
  High = 'high',
  Medium = 'medium',
  Low = 'low',
}

/** How strong the mark of an issue without movement is. It grows with the days. */
export enum IssueAgingLevels {
  Low = 'low',
  Medium = 'medium',
  High = 'high',
}
