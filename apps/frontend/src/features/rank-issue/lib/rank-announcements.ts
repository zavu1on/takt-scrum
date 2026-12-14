import type { Active, Announcements, ScreenReaderInstructions } from '@dnd-kit/core';
import type { TFunction } from 'i18next';

interface SortableData {
  key?: string;
  sortable?: { index: number; items: unknown[] };
}

function describe(item: Pick<Active, 'data'>) {
  const data = item.data.current as SortableData | undefined;
  return {
    key: data?.key ?? '',
    position: (data?.sortable?.index ?? 0) + 1,
    total: data?.sortable?.items.length ?? 0,
  };
}

/**
 * The texts that dnd-kit gives to screen readers while an issue is dragged.
 * @param t The `backlog` translation function.
 */
export function rankAnnouncements(t: TFunction<'backlog'>): {
  announcements: Announcements;
  screenReaderInstructions: ScreenReaderInstructions;
} {
  const moved = (active: Pick<Active, 'data'>, over: Pick<Active, 'data'>) =>
    t('rank.moved', { key: describe(active).key, ...positionOf(over) });
  return {
    announcements: {
      onDragStart: ({ active }) => t('rank.lifted', describe(active)),
      onDragOver: ({ active, over }) => (over ? moved(active, over) : undefined),
      onDragEnd: ({ active, over }) =>
        over ? moved(active, over) : t('rank.cancelled', { key: describe(active).key }),
      onDragCancel: ({ active }) => t('rank.cancelled', { key: describe(active).key }),
    },
    screenReaderInstructions: { draggable: t('rank.instructions') },
  };
}

function positionOf(item: Pick<Active, 'data'>) {
  const { position, total } = describe(item);
  return { position, total };
}
