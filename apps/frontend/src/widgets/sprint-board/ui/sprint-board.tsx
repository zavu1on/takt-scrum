import type { BoardResponse } from '@takt/contracts';
import { useEffect, useRef } from 'react';
import { BOARD_COLUMNS, boardColumnOf } from '@/entities/issue';
import {
  BoardDndProvider,
  BoardDropColumn,
  DraggableBoardCard,
} from '@/features/move-issue-on-board';
import { BoardColumn } from './board-column';
import { BoardEmptyState } from './board-empty-state';
import { SprintBoardHeader } from './sprint-board-header';

interface SprintBoardProps {
  organizationId: string;
  projectKey: string;
  board: BoardResponse;
  /** The time zone of the organization. */
  timeZone: string;
  /** Tells whether the user has the `move_issues` permission. */
  canMove: boolean;
  /** Called with the key of the card that was clicked or confirmed by `Enter`. */
  onOpenIssue: (issueKey: string) => void;
  /** The key of the card that takes the focus, when the panel of an issue has just closed. */
  focusIssueKey?: string;
}

/** The board of the active sprint: the header and the four columns, or the empty state. */
export function SprintBoard({
  organizationId,
  projectKey,
  board,
  timeZone,
  canMove,
  onOpenIssue,
  focusIssueKey,
}: SprintBoardProps) {
  const columnsRef = useRef<HTMLDivElement>(null);
  const hasSprint = board.sprint !== null;

  useEffect(() => {
    if (!focusIssueKey) return;
    columnsRef.current
      ?.querySelector<HTMLElement>(
        `[data-issue-key="${CSS.escape(focusIssueKey)}"] > [role="button"]`,
      )
      ?.focus();
  }, [focusIssueKey, hasSprint]);

  if (!board.sprint) return <BoardEmptyState />;
  return (
    <div className="flex flex-col gap-4">
      <SprintBoardHeader sprint={board.sprint} timeZone={timeZone} />
      <BoardDndProvider organizationId={organizationId} projectKey={projectKey} canMove={canMove}>
        <div ref={columnsRef} className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {BOARD_COLUMNS.map((status) => {
            const issues = board.issues.filter((issue) => boardColumnOf(issue.status) === status);
            return (
              <BoardDropColumn key={status} status={status} className="rounded-lg">
                <BoardColumn status={status} count={issues.length}>
                  {issues.map((issue) => (
                    <li key={issue.id} data-issue-key={issue.key}>
                      <DraggableBoardCard issue={issue} onOpen={() => onOpenIssue(issue.key)} />
                    </li>
                  ))}
                </BoardColumn>
              </BoardDropColumn>
            );
          })}
        </div>
      </BoardDndProvider>
    </div>
  );
}
