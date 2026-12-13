import type { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';

export interface BacklogIssueView {
  id: string;
  number: number;
  type: IssueTypes;
  title: string;
  status: IssueStatuses;
  priority: IssuePriorities;
  storyPoints: number | null;
}

/** Read model of the backlog. */
export abstract class BacklogQuery {
  /** @returns the issues of the project in rank order */
  abstract backlogIssues(projectId: string): Promise<BacklogIssueView[]>;
}
