import type { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';

/** Why an issue is blocked, with the blocking issue as the read model finds it now. */
export interface IssueBlockerView {
  reason: string;
  blockingIssue: { id: string; number: number; title: string } | null;
}

export interface BacklogIssueView {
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
  sprintId: string | null;
  labelIds: string[];
  /** Facts for the Definition of Ready; the backlog section does not expose them. */
  hasDescription: boolean;
  acceptanceCriteriaCount: number;
}

/** Read model of the backlog. */
export abstract class BacklogQuery {
  /** @returns the issues of the project in rank order */
  abstract backlogIssues(projectId: string): Promise<BacklogIssueView[]>;
}
