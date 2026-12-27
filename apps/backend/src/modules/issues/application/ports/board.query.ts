import type { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import type { IssueBlockerView } from './backlog.query.js';

/** A label as the board card shows it. */
export interface BoardLabelView {
  id: string;
  name: string;
  color: string;
}

/** An issue of the active sprint as the board shows it, before the name of the assignee is added. */
export interface BoardIssueView {
  id: string;
  number: number;
  type: IssueTypes;
  title: string;
  status: IssueStatuses;
  priority: IssuePriorities;
  storyPoints: number | null;
  blocker: IssueBlockerView | null;
  assigneeId: string | null;
  epicId: string | null;
  statusChangedAt: Date;
  /** Ordered by name without regard to case. */
  labels: BoardLabelView[];
}

/** Read model of the sprint board. */
export abstract class BoardQuery {
  /** @returns the issues of the sprint that are not deleted, in the order of the sprint (by rank) */
  abstract sprintIssues(projectId: string, sprintId: string): Promise<BoardIssueView[]>;
}
