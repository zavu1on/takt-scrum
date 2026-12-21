import { useDraggable } from '@dnd-kit/core';
import type { BoardIssue } from '@takt/contracts';
import { useEffect, type KeyboardEvent } from 'react';
import { BoardIssueCard } from '@/entities/issue';
import { cn } from '@/shared/lib/utils';
import { useBoardCardKeys } from '../lib/use-board-card-keys';
import { useBoardMove } from './board-move-context';

/** What the drop handler reads from the dragged card. */
export type DragCardData = Pick<BoardIssue, 'key' | 'status'>;

interface DraggableBoardCardProps {
  issue: BoardIssue;
  /** Called by a click and by `Enter`. A drag does not call it. */
  onOpen: () => void;
}

/** A card the user drags by any point. Without the `move_issues` permission it only opens. */
export function DraggableBoardCard({ issue, onOpen }: DraggableBoardCardProps) {
  const { canMove, focusRequest } = useBoardMove();
  const onMoveKey = useBoardCardKeys(issue, canMove);
  const { attributes, listeners, node, setNodeRef, isDragging } = useDraggable({
    id: issue.key,
    disabled: !canMove,
    data: { key: issue.key, status: issue.status } satisfies DragCardData,
  });

  function handleKeyDown(event: KeyboardEvent) {
    onMoveKey(event);
    if (event.key === 'Enter' && event.target === event.currentTarget) onOpen();
  }

  // The card is a new element in its new column, so it takes back the focus a key move asked for.
  useEffect(() => {
    if (focusRequest.current !== issue.key) return;
    node.current?.focus();
    focusRequest.current = null;
  }, [issue.key, issue.status, focusRequest, node]);

  return (
    <BoardIssueCard
      {...attributes}
      {...listeners}
      ref={setNodeRef}
      issue={issue}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      className={cn(canMove && 'cursor-grab touch-none', isDragging && 'opacity-60 shadow-md')}
    />
  );
}
