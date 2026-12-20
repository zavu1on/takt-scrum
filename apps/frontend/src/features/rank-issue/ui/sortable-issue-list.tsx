import { DragOverlay, useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { IssueSummary } from '@takt/contracts';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { cn } from '@/shared/lib/utils';
import type { EmptyDragData, RowDragData } from '../lib/drag-data';
import { DragHandle } from './drag-handle';
import { useIssueDrag } from './issue-drag-context';
import { useSprintZoneRef } from './use-sprint-zone-ref';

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
  /** The id of the section: `backlog` or `sprint:<id>`. It names the sortable container. */
  sectionId: string;
  /** The name that the screen reader hears when an issue is moved into the section. */
  sectionName: string;
  /** The planned sprint of the section, or null for the backlog. */
  sprintId: string | null;
  /** The rows that the section shows. A drop takes its anchor among them. */
  issues: IssueSummary[];
  /** Whether the user has `rank_backlog`. Without it the list is plain and has no handles. */
  canRank: boolean;
  renderRow: (issue: IssueSummary, row: SortableRowProps) => ReactNode;
  /** The accessible name of the list. */
  label: string;
  /** Shown instead of the list when there are no rows. It is a drop target for the lifted issue. */
  empty?: ReactNode;
}

// Same values as `--duration-micro` and `--ease-soft` in styles.css.
const SORT_TRANSITION = { duration: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const DROP_TARGET_CLASS = 'ring-2 ring-ring ring-inset';

function SortableRow({
  issue,
  sectionName,
  sprintId,
  renderRow,
}: {
  issue: IssueSummary;
  sectionName: string;
  sprintId: string | null;
  renderRow: SortableIssueListProps['renderRow'];
}) {
  const data: Omit<RowDragData, 'sortable'> = {
    key: issue.key,
    sectionName,
    sprintId,
    isEpic: issue.type === 'epic',
  };
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: issue.id, data, transition: SORT_TRANSITION });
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

/** The text of an empty section. A lifted issue can be dropped on it to start the section. */
function EmptySection({
  sectionId,
  sectionName,
  sprintId,
  disabled,
  highlighted,
  zoneRef,
  children,
}: {
  sectionId: string;
  sectionName: string;
  sprintId: string | null;
  disabled: boolean;
  highlighted: boolean;
  zoneRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const data: EmptyDragData = { empty: true, sectionId, sectionName, sprintId };
  const { setNodeRef } = useDroppable({ id: `empty:${sectionId}`, data, disabled });
  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        const unregister = typeof zoneRef === 'function' ? zoneRef(node) : undefined;
        return () => {
          setNodeRef(null);
          if (typeof unregister === 'function') unregister();
        };
      }}
      data-section-empty=""
      data-drop-target={highlighted || undefined}
      className={cn('rounded-lg', highlighted && DROP_TARGET_CLASS)}
    >
      {children}
    </div>
  );
}

/**
 * The list of one section inside `IssueDragProvider`. With `canRank` its rows can be dragged by the
 * handle with the mouse, touch or keyboard, also into the other sections. Without it the list is
 * plain.
 */
export function SortableIssueList({
  sectionId,
  sectionName,
  sprintId,
  issues,
  canRank,
  renderRow,
  label,
  empty,
}: SortableIssueListProps) {
  const drag = useIssueDrag();
  const sprintZoneRef = useSprintZoneRef();
  const zoneRef = (node: HTMLElement | null) =>
    sprintId !== null ? sprintZoneRef(node) : undefined;
  // A sprint section does not take an epic: it is not a drop target, so it is never highlighted.
  const refusesDrop = drag.activeIsEpic && sprintId !== null;
  const highlighted =
    !refusesDrop && drag.overSectionId === sectionId && drag.activeSectionId !== sectionId;

  if (issues.length === 0 && empty) {
    if (!canRank) return empty;
    return (
      <EmptySection
        sectionId={sectionId}
        sectionName={sectionName}
        sprintId={sprintId}
        disabled={refusesDrop}
        highlighted={highlighted}
        zoneRef={zoneRef}
      >
        {empty}
      </EmptySection>
    );
  }

  const list = (children: ReactNode) => (
    <ol
      ref={zoneRef}
      aria-label={label}
      data-drop-target={highlighted || undefined}
      className={cn('rounded-lg border bg-card', highlighted && DROP_TARGET_CLASS)}
    >
      {children}
    </ol>
  );

  if (!canRank) return list(issues.map((issue) => renderRow(issue, {})));

  const activeIssue = issues.find(({ id }) => id === drag.activeId);
  return (
    <>
      <SortableContext
        id={sectionId}
        items={issues}
        strategy={verticalListSortingStrategy}
        disabled={{ draggable: false, droppable: refusesDrop }}
      >
        {list(
          issues.map((issue) => (
            <SortableRow
              key={issue.id}
              issue={issue}
              sectionName={sectionName}
              sprintId={sprintId}
              renderRow={renderRow}
            />
          )),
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
    </>
  );
}
