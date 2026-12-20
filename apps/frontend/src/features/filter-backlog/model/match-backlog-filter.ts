import type { BacklogIssue } from '@takt/contracts';
import { NONE, type BacklogFilter } from './backlog-filter';

const anyOf = <T>(chosen: readonly T[], value: T) => chosen.length === 0 || chosen.includes(value);

/**
 * Tells whether the issue passes the filter. Values of one filter are joined with "or", the
 * filters with "and". An empty list of values hides nothing.
 */
export function matchesBacklogFilter(issue: BacklogIssue, filter: BacklogFilter): boolean {
  const query = filter.query.trim().toLowerCase();
  return (
    anyOf(filter.types, issue.type) &&
    anyOf(filter.priorities, issue.priority) &&
    anyOf(filter.epicIds, issue.epicId ?? NONE) &&
    anyOf(filter.assigneeIds, issue.assigneeId ?? NONE) &&
    (filter.labelIds.length === 0 || issue.labelIds.some((id) => filter.labelIds.includes(id))) &&
    (!filter.ready || issue.ready) &&
    (query === '' ||
      issue.title.toLowerCase().includes(query) ||
      issue.key.toLowerCase().includes(query))
  );
}
