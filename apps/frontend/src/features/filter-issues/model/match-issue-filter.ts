import type { IssueType } from '@takt/contracts';
import { NONE, type IssueFilter } from './issue-filter';

export const anyOf = <T>(chosen: readonly T[], value: T) =>
  chosen.length === 0 || chosen.includes(value);

/** The values of an issue that the shared filters look at. */
interface FilteredValues {
  type: IssueType;
  epicId: string | null;
  assigneeId: string | null;
  labelIds: readonly string[];
}

/**
 * Tells whether the values pass the shared filters. Values of one filter are joined with "or",
 * the filters with "and". An empty list of values hides nothing.
 */
export function matchesIssueFilter(values: FilteredValues, filter: IssueFilter): boolean {
  return (
    anyOf(filter.types, values.type) &&
    anyOf(filter.epicIds, values.epicId ?? NONE) &&
    anyOf(filter.assigneeIds, values.assigneeId ?? NONE) &&
    (filter.labelIds.length === 0 || values.labelIds.some((id) => filter.labelIds.includes(id)))
  );
}
