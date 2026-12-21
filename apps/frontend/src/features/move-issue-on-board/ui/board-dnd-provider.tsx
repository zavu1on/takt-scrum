import {
  DndContext,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { BOARD_STATUSES, type BoardStatus } from '@takt/contracts';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { boardColumnOf } from '@/entities/issue';
import { useMoveIssueOnBoardMutation } from '../api/use-move-issue-on-board-mutation';
import { BoardMoveContext, type BoardMoveState } from './board-move-context';
import type { DragCardData } from './draggable-board-card';

interface BoardDndProviderProps {
  organizationId: string;
  projectKey: string;
  /** Tells whether the user has the `move_issues` permission. Without it nothing can be dragged. */
  canMove: boolean;
  children: ReactNode;
}

// A card is wider than a small column on a narrow screen, so the pointer decides first.
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * Holds the one `DndContext` of the board. Columns are drop zones and cards are dragged whole,
 * without a handle: a pointer that moves less than 6 px is a click. There is no keyboard sensor,
 * because it would take `Enter` and `Space`, and `Enter` opens the card. The keys `Shift+←/→`
 * move the card instead.
 */
export function BoardDndProvider({
  organizationId,
  projectKey,
  canMove,
  children,
}: BoardDndProviderProps) {
  const contextId = useId();
  const mutation = useMoveIssueOnBoardMutation(organizationId, projectKey);
  const pointer = useSensor(PointerSensor, { activationConstraint: { distance: 6 } });
  const sensors = useSensors(...(canMove ? [pointer] : []));
  const { mutate } = mutation;
  const [announcement, setAnnouncement] = useState('');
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

  function handleDragEnd({ active, over }: DragEndEvent) {
    const card = active.data.current as DragCardData | undefined;
    const status = over?.id as BoardStatus | undefined;
    if (!card || !status || !BOARD_STATUSES.includes(status)) return;
    // A drop on the column the card stands in changes nothing.
    if (boardColumnOf(card.status) === status) return;
    state.move(card.key, status);
  }

  return (
    <BoardMoveContext value={state}>
      <DndContext
        id={contextId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragEnd={handleDragEnd}
      >
        {children}
      </DndContext>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </BoardMoveContext>
  );
}
