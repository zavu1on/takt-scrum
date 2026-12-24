import { useDraggable } from '@dnd-kit/core';
import type { BoardIssue } from '@takt/contracts';
import { useEffect, useLayoutEffect, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import type { DragCardData } from '../lib/drag-data';
import { useBoardCardKeys } from '../lib/use-board-card-keys';
import { BoardCard } from './board-card';
import { useBoardMove } from './board-move-context';

interface DraggableBoardCardProps {
  issue: BoardIssue;
  /** Called by a click and by `Enter`. A drag does not call it. */
  onOpen: () => void;
}

/** A card the user drags by any point. Without the `move_issues` permission it only opens. */
export function DraggableBoardCard({ issue, onOpen }: DraggableBoardCardProps) {
  const { t } = useTranslation('board');
  const { canMove, focusRequest } = useBoardMove();
  const onMoveKey = useBoardCardKeys(issue, canMove);
  const { attributes, listeners, node, setNodeRef, isDragging } = useDraggable({
    id: issue.key,
    disabled: !canMove,
    data: { issue } satisfies DragCardData,
    attributes: { roleDescription: t('drag.roleDescription') },
  });

  function handleKeyDown(event: KeyboardEvent) {
    onMoveKey(event);
    if (event.key === 'Enter' && event.target === event.currentTarget) onOpen();
  }

  // A card that changes its column, by a move or by the rollback of one, is a new element. The old
  // element asks for the focus only if it has it, so the focus is never taken from another one.
  useLayoutEffect(() => {
    const element = node.current;
    return () => {
      if (element === document.activeElement) focusRequest.current = issue.key;
    };
  }, [issue.key, focusRequest, node]);

  useEffect(() => {
    if (focusRequest.current !== issue.key) return;
    focusRequest.current = null;
    if (document.activeElement === document.body) node.current?.focus();
  }, [issue.key, focusRequest, node]);

  return (
    <BoardCard
      // A card that cannot move takes nothing from dnd-kit: its attributes would call the
      // button disabled, though it opens, and would describe a drag.
      {...(canMove ? { ...attributes, ...listeners } : { role: 'button', tabIndex: 0 })}
      ref={setNodeRef}
      issue={issue}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      className={cn(
        canMove && 'cursor-grab select-none [-webkit-touch-callout:none]',
        isDragging && 'opacity-40',
      )}
    />
  );
}
