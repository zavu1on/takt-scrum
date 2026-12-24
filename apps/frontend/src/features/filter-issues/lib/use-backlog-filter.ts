import { readBacklogFilter, writeBacklogFilter, type BacklogFilter } from '../model';
import { useAddressFilter } from './use-address-filter';

/**
 * Keeps the backlog filter in the page address. Changes replace the history entry, so typing in
 * the search does not fill the history and "Back" leaves the page.
 */
export function useBacklogFilter(): [BacklogFilter, (next: BacklogFilter) => void] {
  return useAddressFilter(readBacklogFilter, writeBacklogFilter);
}
