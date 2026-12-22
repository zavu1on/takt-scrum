import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import {
  isIssueFilterActive,
  knownValues,
  readIssueFilter,
  writeIssueFilter,
  type IssueFilter,
} from '../model';
import type { IssueFilterBarOptions } from '../ui/multi-filter';
import { useIssueFilterOptions } from './use-issue-filter-options';

interface ResolvedBoardFilter {
  /** The filter of the address without the ids that no loaded list knows. */
  filter: IssueFilter;
  setFilter: (next: IssueFilter) => void;
  /** The values the filters offer. */
  options: IssueFilterBarOptions;
  isActive: boolean;
}

/**
 * The board filter of the page address. It reads only the four filters of the board, so other
 * parameters such as the backlog search do not make it active. Changes replace the history entry.
 */
export function useResolvedBoardFilter(
  organizationId: string,
  projectKey: string,
): ResolvedBoardFilter {
  const { options, ids } = useIssueFilterOptions(organizationId, projectKey);
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => knownValues(readIssueFilter(params), ids), [params, ids]);
  const setFilter = useCallback(
    (next: IssueFilter) =>
      setParams((current) => writeIssueFilter(current, next), { replace: true }),
    [setParams],
  );
  return { filter, setFilter, options, isActive: isIssueFilterActive(filter) };
}
