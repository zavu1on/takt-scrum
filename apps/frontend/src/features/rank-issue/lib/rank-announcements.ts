import type { Active, Announcements, ScreenReaderInstructions } from '@dnd-kit/core';
import type { TFunction } from 'i18next';
import { isEmptyData, sectionIdOf, type DragData } from './drag-data';

type Item = Pick<Active, 'data'>;

function describe(item: Item) {
  const data = item.data.current as DragData | undefined;
  if (isEmptyData(data)) return { key: '', section: data.sectionName, position: 1, total: 0 };
  return {
    key: data?.key ?? '',
    section: data?.sectionName ?? '',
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
  const moved = (active: Item, over: Item) => {
    const target = describe(over);
    const key = describe(active).key;
    // Into another section the moved issue is one more row there.
    if (sectionIdOf(active) !== sectionIdOf(over)) {
      return t('rank.movedToSection', {
        key,
        section: target.section,
        position: target.position,
        total: target.total + 1,
      });
    }
    return t('rank.moved', { key, position: target.position, total: target.total });
  };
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
