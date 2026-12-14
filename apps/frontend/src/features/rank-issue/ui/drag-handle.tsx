import { GripVertical } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

interface DragHandleProps extends Omit<ComponentProps<'button'>, 'children'> {
  /** The key of the issue, like `TKT-3`, for the accessible name. */
  issueKey: string;
  /** Whether the row is lifted, which changes the cursor to `grabbing`. */
  isDragging?: boolean;
}

/** The grip that starts dragging an issue. Only the grip drags, so a click on the row stays free. */
export function DragHandle({ issueKey, isDragging, className, ...props }: DragHandleProps) {
  const { t } = useTranslation('backlog');
  return (
    <button
      type="button"
      aria-label={t('rank.handle', { key: issueKey })}
      {...props}
      className={cn(
        'flex size-6 shrink-0 touch-none items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        isDragging ? 'cursor-grabbing' : 'cursor-grab',
        className,
      )}
    >
      <GripVertical aria-hidden className="size-4" />
    </button>
  );
}
