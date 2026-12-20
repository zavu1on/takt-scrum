import type { Active, Over } from '@dnd-kit/core';

/** What a sortable row tells the drag provider about itself. */
export interface RowDragData {
  key: string;
  sectionName: string;
  sprintId: string | null;
  isEpic: boolean;
  /** Added by dnd-kit: the section id, the place in it and the ids of its visible rows. */
  sortable?: { containerId: string | number; index: number; items: (string | number)[] };
}

/** What the drop target of an empty section tells the drag provider. */
export interface EmptyDragData {
  empty: true;
  sectionId: string;
  sectionName: string;
  sprintId: string | null;
}

export type DragData = RowDragData | EmptyDragData;

export function isEmptyData(data: DragData | undefined): data is EmptyDragData {
  return data !== undefined && 'empty' in data;
}

/** The section a dnd-kit item belongs to: a row by its container, an empty text by its data. */
export function sectionIdOf(item: Pick<Active | Over, 'data'>): string | null {
  const data = item.data.current as DragData | undefined;
  if (!data) return null;
  return isEmptyData(data) ? data.sectionId : String(data.sortable?.containerId ?? '');
}
