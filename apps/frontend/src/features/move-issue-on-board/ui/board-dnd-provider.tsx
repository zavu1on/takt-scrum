import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { BOARD_STATUSES, type BoardIssue, type BoardStatus } from '@takt/contracts';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { boardColumnOf } from '@/entities/issue';
import type { DragCardData } from '../lib/drag-data';
import { useMoveIssueOnBoardMutation } from '../api/use-move-issue-on-board-mutation';
import { boardAnnouncements } from '../lib/board-announcements';
import { BoardCard } from './board-card';
import { BoardMoveContext, type BoardMoveState } from './board-move-context';

interface BoardDndProviderProps {
  organizationId: string;
  projectKey: string;
  /** Tells whether the user has the `move_issues` permission. Without it nothing can be dragged. */
  canMove: boolean;
  /** Called with `true` when a card is lifted and with `false` when it is dropped or let go. */
  onDragChange?: (dragging: boolean) => void;
  children: ReactNode;
}

// A card is wider than a small column on a narrow screen, so the pointer decides first.
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * Holds the one `DndContext` of the board. Columns are drop zones and cards are dragged whole,
 * without a handle: a mouse that moves less than 6 px is a click. A finger has to rest on the
 * card first, so a swipe scrolls the page and changes no status. There is no keyboard sensor,
 * because it would take `Enter` and `Space`, and `Enter` opens the card. The keys `Shift+←/→`
 * move the card instead.
 */
export function BoardDndProvider({
  organizationId,
  projectKey,
  canMove,
  onDragChange,
  children,
}: BoardDndProviderProps) {
  const { t } = useTranslation(['board', 'issue']);
  const contextId = useId();
  const mutation = useMoveIssueOnBoardMutation(organizationId, projectKey);
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 6 } });
  const touch = useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } });
  const sensors = useSensors(canMove ? mouse : null, canMove ? touch : null);
  const { mutate } = mutation;
  const [announcement, setAnnouncement] = useState('');
  const [lifted, setLifted] = useState<BoardIssue | null>(null);
  const focusRequest = useRef<string | null>(null);

  const state = useMemo<BoardMoveState>(
    () => ({
      canMove,
      move: (issueKey, status) => mutate({ issueKey, status }),
      announce: setAnnouncement,
      focusRequest,
    }),
    [canMove, mutate],
  );

  function handleDragStart({ active }: DragStartEvent) {
    setLifted((active.data.current as DragCardData | undefined)?.issue ?? null);
    onDragChange?.(true);
  }

  function release() {
    setLifted(null);
    onDragChange?.(false);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    release();
    const card = active.data.current as DragCardData | undefined;
    const status = over?.id as BoardStatus | undefined;
    if (!card || !status || !BOARD_STATUSES.includes(status)) return;
    // A drop on the column the card stands in changes nothing.
    if (boardColumnOf(card.issue.status) === status) return;
    state.move(card.issue.key, status);
  }

  return (
    <BoardMoveContext value={state}>
      <DndContext
        id={contextId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={boardAnnouncements(t)}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={release}
      >
        {children}
        {/* No drop animation: the card is not yet in its new column at the drop, so the copy
            would fly back to the old one. */}
        <DragOverlay dropAnimation={null}>
          {lifted && (
            // The copy is decoration: the real card keeps the focus and the handlers.
            <BoardCard
              issue={lifted}
              aria-hidden
              inert
              className="cursor-grabbing shadow-lg motion-safe:scale-[1.02]"
            />
          )}
        </DragOverlay>
      </DndContext>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </BoardMoveContext>
  );
}
