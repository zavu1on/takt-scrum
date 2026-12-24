import { issueTypeSchema, type IssueType } from '@takt/contracts';

/** The value of the epic and assignee filters that picks issues without an epic or assignee. */
export const NONE = 'none';

/** The filters that the backlog and the board share. */
export interface IssueFilter {
  types: IssueType[];
  /** Epic ids or `NONE`. */
  epicIds: string[];
  /** User ids or `NONE`. */
  assigneeIds: string[];
  labelIds: string[];
}

export function emptyIssueFilter(): IssueFilter {
  return { types: [], epicIds: [], assigneeIds: [], labelIds: [] };
}

export function isIssueFilterActive(filter: IssueFilter): boolean {
  return (
    filter.types.length > 0 ||
    filter.epicIds.length > 0 ||
    filter.assigneeIds.length > 0 ||
    filter.labelIds.length > 0
  );
}

/** The names of the address parameters of the shared filters. */
export const ISSUE_FILTER_PARAMS = {
  types: 'type',
  epicIds: 'epic',
  assigneeIds: 'assignee',
  labelIds: 'label',
} as const;

/** Reads the shared filters from the page address. Unknown types are dropped. */
export function readIssueFilter(params: URLSearchParams): IssueFilter {
  return {
    types: params.getAll(ISSUE_FILTER_PARAMS.types).flatMap((value) => {
      const parsed = issueTypeSchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
    epicIds: params.getAll(ISSUE_FILTER_PARAMS.epicIds),
    assigneeIds: params.getAll(ISSUE_FILTER_PARAMS.assigneeIds),
    labelIds: params.getAll(ISSUE_FILTER_PARAMS.labelIds),
  };
}

/**
 * Writes the shared filters into a copy of the params. Other parameters stay as they are.
 * @returns The new params. The input is not changed.
 */
export function writeIssueFilter(params: URLSearchParams, filter: IssueFilter): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [field, key] of Object.entries(ISSUE_FILTER_PARAMS)) {
    next.delete(key);
    for (const value of filter[field as keyof IssueFilter]) next.append(key, value);
  }
  return next;
}

/** The ids a filter may keep. A list that is not loaded yet is `undefined`. */
export interface IssueFilterIds {
  epicIds?: readonly string[];
  assigneeIds?: readonly string[];
  labelIds?: readonly string[];
}

const keep = (ids: string[], known: readonly string[] | undefined, allowNone: boolean) =>
  known ? ids.filter((id) => (allowNone && id === NONE) || known.includes(id)) : ids;

/** Drops ids that are not among the loaded options. A list that is not loaded yet keeps its ids. */
export function knownValues<T extends IssueFilter>(filter: T, options: IssueFilterIds): T {
  return {
    ...filter,
    epicIds: keep(filter.epicIds, options.epicIds, true),
    assigneeIds: keep(filter.assigneeIds, options.assigneeIds, true),
    labelIds: keep(filter.labelIds, options.labelIds, false),
  };
}
