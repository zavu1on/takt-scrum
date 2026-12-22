import { issuePrioritySchema, type IssuePriority } from '@takt/contracts';
import {
  emptyIssueFilter,
  ISSUE_FILTER_PARAMS,
  isIssueFilterActive,
  NONE,
  readIssueFilter,
  type IssueFilter,
  type IssueFilterIds,
} from './issue-filter';

export { knownValues } from './issue-filter';
export { NONE };

export interface BacklogFilter extends IssueFilter {
  priorities: IssuePriority[];
  ready: boolean;
  query: string;
}

/** The ids the filter may keep. A list that is not loaded yet is `undefined`. */
export type BacklogFilterOptions = IssueFilterIds;

export function emptyBacklogFilter(): BacklogFilter {
  return { ...emptyIssueFilter(), priorities: [], ready: false, query: '' };
}

const PARAMS = {
  types: ISSUE_FILTER_PARAMS.types,
  priorities: 'priority',
  epicIds: ISSUE_FILTER_PARAMS.epicIds,
  assigneeIds: ISSUE_FILTER_PARAMS.assigneeIds,
  labelIds: ISSUE_FILTER_PARAMS.labelIds,
} as const;
const READY = 'ready';
const QUERY = 'q';

/** Reads the filter from the page address. Unknown types and priorities are dropped. */
export function readBacklogFilter(params: URLSearchParams): BacklogFilter {
  return {
    ...readIssueFilter(params),
    priorities: params.getAll(PARAMS.priorities).flatMap((value) => {
      const parsed = issuePrioritySchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
    ready: params.get(READY) === '1',
    query: params.get(QUERY) ?? '',
  };
}

/**
 * Writes the filter into a copy of the params. Parameters of other features stay as they are.
 * @returns The new params. The input is not changed.
 */
export function writeBacklogFilter(
  params: URLSearchParams,
  filter: BacklogFilter,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of [...Object.values(PARAMS), READY, QUERY]) next.delete(key);
  for (const field of Object.keys(PARAMS) as (keyof typeof PARAMS)[]) {
    for (const value of filter[field]) next.append(PARAMS[field], value);
  }
  if (filter.ready) next.set(READY, '1');
  if (filter.query !== '') next.set(QUERY, filter.query);
  return next;
}

export function isBacklogFilterActive(filter: BacklogFilter): boolean {
  return (
    isIssueFilterActive(filter) ||
    filter.priorities.length > 0 ||
    filter.ready ||
    filter.query.trim() !== ''
  );
}
