import type { IssueSummary } from '@takt/contracts';
import { useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';

/**
 * Makes the list one tab stop. The active issue is kept by id, so it stays active when the rows
 * change places. `ArrowUp` and `ArrowDown` move the focus to the next row and stop at the edges.
 * @returns The active row id (the first row when the stored one is gone), the ref setter and the
 *   handlers for a row, and `focusRow` for code that puts the focus back on a row.
 */
export function useRowFocus(issues: IssueSummary[]) {
  const [storedId, setStoredId] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const activeId = issues.some(({ id }) => id === storedId) ? storedId : (issues[0]?.id ?? null);

  function focusRow(issueId: string) {
    rows.current.get(issueId)?.focus();
  }

  function rowProps(issueId: string) {
    return {
      ref: (node: HTMLElement | null) => {
        if (!node) return () => {};
        rows.current.set(issueId, node);
        // Only the node that is still stored may remove its entry, so a late cleanup of an old node
        // cannot drop the entry of a newer one.
        return () => {
          if (rows.current.get(issueId) === node) rows.current.delete(issueId);
        };
      },
      tabIndex: issueId === activeId ? 0 : -1,
      onFocus: (event: FocusEvent<HTMLElement>) => {
        // Focus from a child bubbles here, but only the row itself becomes active.
        if (event.target === event.currentTarget) setStoredId(issueId);
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget) return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        const index = issues.findIndex(({ id }) => id === issueId);
        const next = issues[index + step];
        if (next) focusRow(next.id);
      },
    };
  }

  return { rowProps, focusRow };
}
