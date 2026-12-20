import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { readBacklogFilter, writeBacklogFilter, type BacklogFilter } from '../model';

/**
 * Keeps the backlog filter in the page address. Changes replace the history entry, so typing in
 * the search does not fill the history and "Back" leaves the page.
 */
export function useBacklogFilter(): [BacklogFilter, (next: BacklogFilter) => void] {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => readBacklogFilter(params), [params]);
  const setFilter = useCallback(
    (next: BacklogFilter) =>
      setParams((current) => writeBacklogFilter(current, next), { replace: true }),
    [setParams],
  );
  return [filter, setFilter];
}
