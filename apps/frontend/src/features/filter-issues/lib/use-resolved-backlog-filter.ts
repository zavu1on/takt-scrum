import { useMemo } from 'react';
import { isBacklogFilterActive, knownValues, type BacklogFilter } from '../model';
import type { BacklogFilterBarOptions } from '../ui/backlog-filter-bar';
import { useBacklogFilter } from './use-backlog-filter';
import { useIssueFilterOptions } from './use-issue-filter-options';

interface ResolvedBacklogFilter {
  /** The filter of the address without the ids that no loaded list knows. */
  filter: BacklogFilter;
  setFilter: (next: BacklogFilter) => void;
  /** The values the filters offer. */
  options: BacklogFilterBarOptions;
  isActive: boolean;
  /** Whether the backlog is loaded, so the options hold the epics. */
  isReady: boolean;
}

/**
 * The backlog filter of the page address, resolved against the epics, members and labels of the
 * project. An id from the address that no loaded list knows is ignored, and the address stays as it is.
 */
export function useResolvedBacklogFilter(
  organizationId: string,
  projectKey: string,
): ResolvedBacklogFilter {
  const { options, ids, isReady } = useIssueFilterOptions(organizationId, projectKey);
  const [urlFilter, setFilter] = useBacklogFilter();
  const filter = useMemo(() => knownValues(urlFilter, ids), [urlFilter, ids]);
  return {
    filter,
    setFilter,
    options,
    isActive: isBacklogFilterActive(filter),
    isReady,
  };
}
