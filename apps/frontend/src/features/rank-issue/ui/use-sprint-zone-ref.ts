import { useCallback } from 'react';
import { useIssueDrag } from './issue-drag-context';

/**
 * A ref callback that makes an element a part of a sprint section: a dragged epic cannot be
 * dropped on it. Put it on the container of the whole section, with its heading and warning.
 */
export function useSprintZoneRef() {
  const { registerSprintZone } = useIssueDrag();
  return useCallback(
    (node: HTMLElement | null) => (node ? registerSprintZone(node) : undefined),
    [registerSprintZone],
  );
}
