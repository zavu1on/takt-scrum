import { useCallback } from 'react';
import { useIssueDrag } from './issue-drag-context';

/**
 * A ref callback that makes an element a closed zone: no row can be dropped on it, so a row
 * lifted over it goes back and sends no request. Put it on the container of the whole section.
 */
export function useClosedZoneRef() {
  const { registerClosedZone } = useIssueDrag();
  return useCallback(
    (node: HTMLElement | null) => (node ? registerClosedZone(node) : undefined),
    [registerClosedZone],
  );
}
