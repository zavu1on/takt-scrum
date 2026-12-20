import {
  issuePrioritySchema,
  issueTypeSchema,
  type IssuePriority,
  type IssueType,
} from '@takt/contracts';

/** The value of the epic and assignee filters that picks issues without an epic or assignee. */
export const NONE = 'none';

export interface BacklogFilter {
  types: IssueType[];
  priorities: IssuePriority[];
  /** Epic ids or `NONE`. */
  epicIds: string[];
  /** User ids or `NONE`. */
  assigneeIds: string[];
  labelIds: string[];
  ready: boolean;
  query: string;
}

/** The ids the filter may keep. A list that is not loaded yet is `undefined`. */
export interface BacklogFilterOptions {
  epicIds?: readonly string[];
  assigneeIds?: readonly string[];
  labelIds?: readonly string[];
}

export function emptyBacklogFilter(): BacklogFilter {
  return {
    types: [],
    priorities: [],
    epicIds: [],
    assigneeIds: [],
    labelIds: [],
    ready: false,
    query: '',
  };
}

const PARAMS = {
  types: 'type',
  priorities: 'priority',
  epicIds: 'epic',
  assigneeIds: 'assignee',
  labelIds: 'label',
} as const;
const READY = 'ready';
const QUERY = 'q';

/** Reads the filter from the page address. Unknown types and priorities are dropped. */
export function readBacklogFilter(params: URLSearchParams): BacklogFilter {
  return {
    types: params.getAll(PARAMS.types).flatMap((value) => {
      const parsed = issueTypeSchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
    priorities: params.getAll(PARAMS.priorities).flatMap((value) => {
      const parsed = issuePrioritySchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
    epicIds: params.getAll(PARAMS.epicIds),
    assigneeIds: params.getAll(PARAMS.assigneeIds),
    labelIds: params.getAll(PARAMS.labelIds),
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
    filter.types.length > 0 ||
    filter.priorities.length > 0 ||
    filter.epicIds.length > 0 ||
    filter.assigneeIds.length > 0 ||
    filter.labelIds.length > 0 ||
    filter.ready ||
    filter.query.trim() !== ''
  );
}

const keep = (ids: string[], known: readonly string[] | undefined, allowNone: boolean) =>
  known ? ids.filter((id) => (allowNone && id === NONE) || known.includes(id)) : ids;

/** Drops ids that are not among the loaded options. A list that is not loaded yet keeps its ids. */
export function knownValues(filter: BacklogFilter, options: BacklogFilterOptions): BacklogFilter {
  return {
    ...filter,
    epicIds: keep(filter.epicIds, options.epicIds, true),
    assigneeIds: keep(filter.assigneeIds, options.assigneeIds, true),
    labelIds: keep(filter.labelIds, options.labelIds, false),
  };
}
