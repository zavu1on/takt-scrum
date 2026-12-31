import type { BoardResponse, Sprint } from '@takt/contracts';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BOARD_COLUMNS, boardColumnOf } from '@/entities/issue';
import { useCurrentUser } from '@/entities/session';
import { NoActiveSprint } from '@/entities/sprint';
import {
  BoardFilterBar,
  matchesBoardFilter,
  useResolvedBoardFilter,
} from '@/features/filter-issues';
import {
  BoardDndProvider,
  BoardDropColumn,
  DraggableBoardCard,
} from '@/features/move-issue-on-board';
import { BoardColumn } from './board-column';
import { SprintBoardHeader } from './sprint-board-header';

interface SprintBoardProps {
  organizationId: string;
  projectKey: string;
  board: BoardResponse;
  /** The time zone of the organization. */
  timeZone: string;
  /** Tells whether the user has the `move_issues` permission. */
  canMove: boolean;
  /** Tells whether the user has the `manage_sprints` permission. */
  canManageSprints: boolean;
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
  canManageSprints,
  onOpenIssue,
  focusIssueKey,
}: SprintBoardProps) {
  const { t } = useTranslation('board');
  const { data: user } = useCurrentUser();
  const { filter, setFilter, options, isActive } = useResolvedBoardFilter(
    organizationId,
    projectKey,
  );
  // The sprint of the open completion dialog. The header holds that dialog, so it stays with this
  // sprint even when the board loses it: the dialog has to report that someone has completed it.
  const [completing, setCompleting] = useState<Sprint | null>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  // The board as it was when a card was lifted. Nothing may move under the hand, so it is drawn
  // until the drop. The reads go on, and the drop shows the latest of them.
  const [held, setHeld] = useState<BoardResponse | null>(null);
  const shown = held ?? board;
  const hasSprint = shown.sprint !== null;

  useEffect(() => {
    if (!focusIssueKey) return;
    columnsRef.current
      ?.querySelector<HTMLElement>(
        `[data-issue-key="${CSS.escape(focusIssueKey)}"] > [role="button"]`,
      )
      ?.focus();
  }, [focusIssueKey, hasSprint]);

  const sprint = completing ?? shown.sprint;
  if (!sprint) return <NoActiveSprint />;
  const visible = shown.issues.filter((issue) => matchesBoardFilter(issue, filter));
  return (
    <div className="flex flex-col gap-4">
      <SprintBoardHeader
        organizationId={organizationId}
        projectKey={projectKey}
        sprint={sprint}
        canManage={canManageSprints}
        onCompletionOpenChange={(open) => setCompleting(open ? sprint : null)}
        timeZone={timeZone}
      />
      <BoardFilterBar
        filter={filter}
        onChange={setFilter}
        options={options}
        currentUserId={user?.id}
      />
      {shown.issues.length > 0 && visible.length === 0 && (
        <p className="text-muted-foreground">{t('filters.noMatch')}</p>
      )}
      <BoardDndProvider
        organizationId={organizationId}
        projectKey={projectKey}
        canMove={canMove}
        onDragChange={(dragging) => setHeld(dragging ? board : null)}
      >
        <div ref={columnsRef} className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {BOARD_COLUMNS.map((status) => {
            const inColumn = (issue: (typeof visible)[number]) =>
              boardColumnOf(issue.status) === status;
            const issues = visible.filter(inColumn);
            return (
              <BoardDropColumn key={status} status={status} className="rounded-lg">
                <BoardColumn
                  status={status}
                  shown={issues.length}
                  count={shown.issues.filter(inColumn).length}
                  isFiltered={isActive}
                >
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
