import { useDroppable } from '@dnd-kit/core';
import type { BoardStatus } from '@takt/contracts';
import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

interface BoardDropColumnProps extends ComponentProps<'div'> {
  status: BoardStatus;
}

/** A column of the board. A card dropped on it takes the status of the column. */
export function BoardDropColumn({ status, className, ...props }: BoardDropColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      {...props}
      ref={setNodeRef}
      data-over={isOver || undefined}
      className={cn(
        'transition-colors duration-(--duration-micro) ease-(--ease-soft) data-over:bg-accent',
        className,
      )}
    />
  );
}
