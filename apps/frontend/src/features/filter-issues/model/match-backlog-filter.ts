import type { BacklogIssue } from '@takt/contracts';
import type { BacklogFilter } from './backlog-filter';
import { anyOf, matchesIssueFilter } from './match-issue-filter';

/**
 * Tells whether the issue passes the filter. Values of one filter are joined with "or", the
 * filters with "and". An empty list of values hides nothing.
 */
export function matchesBacklogFilter(issue: BacklogIssue, filter: BacklogFilter): boolean {
  const query = filter.query.trim().toLowerCase();
  return (
    matchesIssueFilter(issue, filter) &&
    anyOf(filter.priorities, issue.priority) &&
    (!filter.ready || issue.ready) &&
    (query === '' ||
      issue.title.toLowerCase().includes(query) ||
      issue.key.toLowerCase().includes(query))
  );
}
