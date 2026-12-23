import type { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import type { IssueBlockerView } from './backlog.query.js';

/** An open issue of one user, before the facts of its project and sprint are added. */
export interface MyIssueView {
  id: string;
  projectId: string;
  number: number;
  type: IssueTypes;
  title: string;
  status: IssueStatuses;
  priority: IssuePriorities;
  storyPoints: number | null;
  blocker: IssueBlockerView | null;
  sprintId: string | null;
  updatedAt: Date;
}

/** Read model of "My issues" on the organization home. */
export abstract class MyIssuesQuery {
  /**
   * @returns the issues of the listed projects that are assigned to the user, are not done and are
   *   not deleted, in no particular order
   */
  abstract openAssignedTo(
    organizationId: string,
    projectIds: readonly string[],
    userId: string,
  ): Promise<MyIssueView[]>;
}
