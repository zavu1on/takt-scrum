import type { BacklogIssue, BacklogResponse } from '@takt/contracts';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BacklogIssueRow, moveTarget } from '@/entities/issue';
import { cn } from '@/shared/lib/utils';
import { useRowFocus } from '../lib/use-row-focus';
import { IssueMoveMenu } from './issue-move-menu';
import { useIssueDrag } from './issue-drag-context';
import { SortableIssueList } from './sortable-issue-list';

interface SectionIssueListProps {
  /** The planned sprint of the section, or null for the backlog section. */
  sprintId: string | null;
  /** The name of the section, which the screen reader hears when an issue is moved into it. */
  sectionName: string;
  /** The accessible name of the list. */
  label: string;
  /** The rows the section shows, after the filter. */
  issues: BacklogIssue[];
  /** Decides which rows of the section the filter shows. Used to find the neighbour of a moved row. */
  matches?: (issue: BacklogIssue) => boolean;
  /** Whether the user has `rank_backlog`. Without it the rows have no handles and no keys to move. */
  canRank: boolean;
  /**
   * Whether rows can be moved into and out of the section with the handle and the row menu.
   * Without it, like in an active sprint, the rows have neither, and only `Alt+↑/↓` reorders them.
   */
  crossSection?: boolean;
  /** The key of the issue whose card is open: its row is marked as current. */
  openIssueKey?: string;
  /** Called with the key of the row that was clicked or confirmed by `Enter`. */
  onOpenIssue?: (issueKey: string) => void;
  /** The key of a row that takes the focus once, like the issue whose card was just closed. */
  focusIssueKey?: string;
  /** Puts the focus on the first row once, like after the open issue was deleted. */
  focusList?: boolean;
  /** Shown instead of the list when the section has no rows. */
  empty?: ReactNode;
  /** The backlog, which the row menu reads the sprints to move to from. */
  backlog?: BacklogResponse;
}

/**
 * The rows of one section, backlog, planned or active sprint: focus with the arrows, `Alt+↑/↓` to move a
 * row inside the section, a click or `Enter` to open the card, and drag handles. Every section is
 * one tab stop, and the keys do not leave it.
 */
export function SectionIssueList({
  sprintId,
  sectionName,
  label,
  issues,
  matches = () => true,
  canRank,
  crossSection = true,
  openIssueKey,
  onOpenIssue,
  focusIssueKey,
  focusList,
  empty,
  backlog,
}: SectionIssueListProps) {
  const { t } = useTranslation('backlog');
  const drag = useIssueDrag();
  const { rowProps, focusRow } = useRowFocus(issues);
  const [announcement, setAnnouncement] = useState('');
  // The issue that was moved by the keyboard: React can drop the focus when it moves the row.
  const movedId = useRef<string | null>(null);

  useEffect(() => {
    if (!movedId.current) return;
    const id = movedId.current;
    movedId.current = null;
    if (document.activeElement === document.body) focusRow(id);
  }, [issues]);

  const hasRows = issues.length > 0;
  useEffect(() => {
    const target = issues.find(({ key }) => key === focusIssueKey);
    if (target) focusRow(target.id);
    // Only a new key or the arrival of rows moves the focus, not every change of the rows.
  }, [focusIssueKey, hasRows]);

  const firstId = issues[0]?.id;
  const listFocused = useRef(false);
  useEffect(() => {
    if (!focusList) listFocused.current = false;
    else if (firstId && !listFocused.current) {
      listFocused.current = true;
      focusRow(firstId);
    }
    // The router state keeps `focusList` until the next navigation, so the focus moves only once.
  }, [focusList, firstId]);

  function moveByKey(event: KeyboardEvent<HTMLElement>, issueId: string) {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!event.altKey || step === 0 || event.target !== event.currentTarget) return false;
    event.preventDefault();
    const list = (drag.sectionIssues(sprintId) ?? issues).filter(matches);
    const index = list.findIndex(({ id }) => id === issueId);
    const target = canRank && index >= 0 ? moveTarget(list, index, index + step) : null;
    if (!target) return true;
    movedId.current = target.issueId;
    drag.move({ ...target, sprintId });
    setAnnouncement(
      t('rank.moved', { key: list[index]?.key, position: index + step + 1, total: list.length }),
    );
    return true;
  }

  return (
    <>
      <SortableIssueList
        sectionId={sprintId ? `sprint:${sprintId}` : 'backlog'}
        sectionName={sectionName}
        sprintId={sprintId}
        label={label}
        issues={issues}
        canRank={canRank && crossSection}
        empty={empty}
        renderRow={(issue, row) => {
          if (row.overlay) {
            return (
              <BacklogIssueRow
                key={issue.id}
                issue={issue}
                className={row.className}
                style={row.style}
                handle={row.handle}
                aria-hidden
              />
            );
          }
          const props = rowProps(issue.id);
          return (
            <BacklogIssueRow
              key={issue.id}
              issue={issue}
              {...props}
              {...row}
              actions={
                canRank && crossSection && backlog ? (
                  <IssueMoveMenu issue={issue} backlog={backlog} />
                ) : undefined
              }
              className={cn(row.className, issue.key === openIssueKey && 'bg-accent')}
              aria-current={issue.key === openIssueKey ? 'true' : undefined}
              onClick={(event) => {
                // A control of the row, like the drag handle, has its own meaning and does not open the card.
                if (!event.currentTarget.contains(event.target as Node)) return;
                if ((event.target as HTMLElement).closest('button')) return;
                onOpenIssue?.(issue.key);
              }}
              ref={(node) => {
                const detach = props.ref(node);
                if (typeof row.ref === 'function') row.ref(node);
                return () => {
                  detach();
                  if (typeof row.ref === 'function') row.ref(null);
                };
              }}
              onKeyDown={(event) => {
                if (moveByKey(event, issue.id)) return;
                if (
                  event.key === 'Enter' &&
                  event.target === event.currentTarget &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  onOpenIssue?.(issue.key);
                  return;
                }
                props.onKeyDown(event);
              }}
            />
          );
        }}
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
