import type { BoardIssue } from '@takt/contracts';
import type { IssueFilter } from './issue-filter';
import { matchesIssueFilter } from './match-issue-filter';

/** Tells whether the card of the board passes the filter. */
export function matchesBoardFilter(issue: BoardIssue, filter: IssueFilter): boolean {
  return matchesIssueFilter(
    {
      type: issue.type,
      epicId: issue.epicId,
      assigneeId: issue.assignee?.userId ?? null,
      labelIds: issue.labels.map(({ id }) => id),
    },
    filter,
  );
}
