import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { IssueSummary } from '@takt/contracts';
import { useId, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { moveTarget } from '@/entities/issue';
import { rankAnnouncements } from '../lib/rank-announcements';
import { DragHandle } from './drag-handle';

/** What the list gives a row to render: the sortable ref, style and class, and the handle. */
export interface SortableRowProps {
  ref?: Ref<HTMLElement>;
  style?: CSSProperties;
  className?: string;
  handle?: ReactNode;
  /**
   * Set for the lifted copy in the drag overlay. The copy is decoration: the row must not give it
   * the focus, the ref or the key handlers of the real row, and it is hidden from assistive technology.
   */
  overlay?: boolean;
}

interface SortableIssueListProps {
  issues: IssueSummary[];
  /** Whether the user has `rank_backlog`. Without it the list is plain and has no handles. */
  canRank: boolean;
  /** Called with the request for the moved issue, never for a drop on the same place. */
  onMove: (move: { issueId: string; afterIssueId: string | null }) => void;
  renderRow: (issue: IssueSummary, row: SortableRowProps) => ReactNode;
  /** The accessible name of the list. */
  label: string;
}

// Same values as `--duration-micro` and `--ease-soft` in styles.css.
const SORT_TRANSITION = { duration: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function SortableRow({
  issue,
  renderRow,
}: {
  issue: IssueSummary;
  renderRow: SortableIssueListProps['renderRow'];
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: issue.id, data: { key: issue.key }, transition: SORT_TRANSITION });
  return renderRow(issue, {
    ref: setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition },
    // The source row stays as the dashed drop target while the overlay shows the lifted copy.
    className: isDragging
      ? 'border border-dashed border-muted-foreground/50 bg-muted [&>*]:invisible'
      : undefined,
    handle: (
      <DragHandle
        ref={setActivatorNodeRef}
        issueKey={issue.key}
        isDragging={isDragging}
        {...attributes}
        {...listeners}
      />
    ),
  });
}

/**
 * The backlog list. With `canRank` its rows can be dragged by the handle with the mouse, touch or
 * keyboard. Without it the list is plain.
 */
export function SortableIssueList({
  issues,
  canRank,
  onMove,
  renderRow,
  label,
}: SortableIssueListProps) {
  const { t } = useTranslation('backlog');
  const contextId = useId();
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const list = (children: ReactNode) => (
    <ol aria-label={label} className="rounded-lg border bg-card">
      {children}
    </ol>
  );

  if (!canRank) return list(issues.map((issue) => renderRow(issue, {})));

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over) return;
    const target = moveTarget(
      issues,
      issues.findIndex(({ id }) => id === active.id),
      issues.findIndex(({ id }) => id === over.id),
    );
    if (target) onMove(target);
  }

  const activeIssue = issues.find(({ id }) => id === activeId);
  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      accessibility={rankAnnouncements(t)}
      onDragStart={({ active }: DragStartEvent) => setActiveId(String(active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <SortableContext items={issues} strategy={verticalListSortingStrategy}>
        {list(
          issues.map((issue) => <SortableRow key={issue.id} issue={issue} renderRow={renderRow} />),
        )}
      </SortableContext>
      <DragOverlay wrapperElement="ol">
        {activeIssue
          ? renderRow(activeIssue, {
              className: 'rounded-lg border border-muted-foreground/30 bg-card shadow-lg',
              style: { transform: 'scale(1.02)' },
              overlay: true,
              handle: (
                <DragHandle issueKey={activeIssue.key} isDragging tabIndex={-1} aria-hidden />
              ),
            })
          : null}
      </DragOverlay>
    </DndContext>
  );
}
