import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifier,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useQueryClient } from '@tanstack/react-query';
import type { BacklogResponse } from '@takt/contracts';
import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { issueKeys, moveTarget } from '@/entities/issue';
import { isEmptyData, sectionIdOf, type DragData } from '../lib/drag-data';
import { refuseInsideZones } from '../lib/refuse-zones';
import { rankAnnouncements } from '../lib/rank-announcements';
import { useRankIssueMutation } from '../api/use-rank-issue-mutation';
import { IssueDragContext, type IssueDragState } from './issue-drag-context';

interface IssueDragProviderProps {
  organizationId: string;
  projectKey: string;
  children: ReactNode;
}

const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * Holds the one `DndContext` of the backlog page, so a row can be dragged from one section into
 * another. The lists of the sections register their rows and the text of an empty section as drop
 * targets, and a drop sends the move request.
 */
export function IssueDragProvider({
  organizationId,
  projectKey,
  children,
}: IssueDragProviderProps) {
  const { t } = useTranslation('backlog');
  const contextId = useId();
  const queryClient = useQueryClient();
  const rank = useRankIssueMutation(organizationId, projectKey);
  const [active, setActive] = useState<{ id: string; isEpic: boolean; sectionId: string } | null>(
    null,
  );
  const [overSectionId, setOverSectionId] = useState<string | null>(null);
  // Sprint sections do not take an epic. The drop over one has no target, or the nearest row of the
  // backlog would take it and the epic would be moved there.
  const sprintZones = useRef(new Set<HTMLElement>());
  // Closed zones refuse every lifted row, for example the section of the active sprint.
  const closedZones = useRef(new Set<HTMLElement>());
  const registerClosedZone = useCallback((node: HTMLElement) => {
    closedZones.current.add(node);
    return () => void closedZones.current.delete(node);
  }, []);
  const epicLifted = useRef(false);
  const registerSprintZone = useCallback((node: HTMLElement) => {
    sprintZones.current.add(node);
    return () => void sprintZones.current.delete(node);
  }, []);
  const collisionDetection = useMemo(
    () =>
      refuseInsideZones(closestCenter, () =>
        [...(epicLifted.current ? sprintZones.current : []), ...closedZones.current].map((node) =>
          node.getBoundingClientRect(),
        ),
      ),
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function clear() {
    epicLifted.current = false;
    setActive(null);
    setOverSectionId(null);
  }

  function handleDragStart({ active: lifted }: DragStartEvent) {
    const data = lifted.data.current as DragData | undefined;
    epicLifted.current = !isEmptyData(data) && Boolean(data?.isEpic);
    setActive({
      id: String(lifted.id),
      isEpic: epicLifted.current,
      sectionId: sectionIdOf(lifted) ?? '',
    });
  }

  function handleDragOver({ over }: DragOverEvent) {
    setOverSectionId(over ? sectionIdOf(over) : null);
  }

  function handleDragEnd({ active: lifted, over }: DragEndEvent) {
    clear();
    const overData = over?.data.current as DragData | undefined;
    if (!over || !overData) return;
    const issueId = String(lifted.id);
    if (isEmptyData(overData)) {
      rank.mutate({ issueId, sprintId: overData.sprintId, afterIssueId: null });
      return;
    }
    const items = (overData.sortable?.items ?? []).map(String);
    const overIndex = overData.sortable?.index ?? 0;
    if (sectionIdOf(lifted) === sectionIdOf(over)) {
      const target = moveTarget(
        items.map((id) => ({ id })),
        items.indexOf(issueId),
        overIndex,
      );
      if (target) rank.mutate({ ...target, sprintId: overData.sprintId });
      return;
    }
    // Into another section the row goes before the row under it, or after it when dropped below its middle.
    const translated = lifted.rect.current.translated;
    const below = translated !== null && translated.top > over.rect.top + over.rect.height / 2;
    const afterIssueId = items[below ? overIndex : overIndex - 1] ?? null;
    rank.mutate({ issueId, sprintId: overData.sprintId, afterIssueId });
  }

  const state = useMemo<IssueDragState>(
    () => ({
      activeId: active?.id ?? null,
      activeIsEpic: active?.isEpic ?? false,
      activeSectionId: active?.sectionId ?? null,
      overSectionId,
      sectionIssues: (sprintId) =>
        queryClient
          .getQueryData<BacklogResponse>(issueKeys.backlog(organizationId, projectKey))
          ?.sections.find((section) =>
            section.kind === 'backlog' ? sprintId === null : section.sprint.id === sprintId,
          )?.issues,
      registerSprintZone,
      registerClosedZone,
      move: (move) => rank.mutate(move),
    }),
    [
      active,
      overSectionId,
      registerSprintZone,
      registerClosedZone,
      rank.mutate,
      queryClient,
      organizationId,
      projectKey,
    ],
  );

  return (
    <IssueDragContext value={state}>
      <DndContext
        id={contextId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        modifiers={[restrictToVerticalAxis]}
        accessibility={rankAnnouncements(t)}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={clear}
      >
        {children}
      </DndContext>
    </IssueDragContext>
  );
}
