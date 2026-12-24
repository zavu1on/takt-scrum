import type { IssueFilter } from './issue-filter';

/**
 * «Только мои» is a shortcut of the assignee filter, so it has no parameter of its own. It is
 * pressed when exactly the current user is chosen.
 */
export function isOnlyMine(filter: IssueFilter, userId: string): boolean {
  return filter.assigneeIds.length === 1 && filter.assigneeIds[0] === userId;
}

/** Chooses only the current user, or removes the chosen assignees when it is already pressed. */
export function toggleOnlyMine<T extends IssueFilter>(filter: T, userId: string): T {
  return { ...filter, assigneeIds: isOnlyMine(filter, userId) ? [] : [userId] };
}
