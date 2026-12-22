import type { Active, Announcements, Over, ScreenReaderInstructions } from '@dnd-kit/core';
import type { BoardStatus } from '@takt/contracts';
import type { TFunction } from 'i18next';
import { boardColumnOf } from '@/entities/issue';
import type { DragCardData } from './drag-data';

const cardOf = (active: Active) => (active.data.current as DragCardData).issue;

/**
 * The texts that dnd-kit gives to screen readers for the cards of the board. They replace the
 * default ones, which are in English and tell the user to press space.
 * @param t The translation function with the `board` and `issue` namespaces.
 */
export function boardAnnouncements(t: TFunction<['board', 'issue']>): {
  announcements: Announcements;
  screenReaderInstructions: ScreenReaderInstructions;
} {
  const nameOf = (status: BoardStatus) => t(`status.${status}`, { ns: 'issue' });
  const cancelled = (active: Active) => t('drag.cancelled', { key: cardOf(active).key });
  const dropped = (active: Active, over: Over) => {
    const { key, status } = cardOf(active);
    const target = over.id as BoardStatus;
    if (boardColumnOf(status) === target) return cancelled(active);
    return t('announce.moved', { key, column: nameOf(target) });
  };
  return {
    announcements: {
      onDragStart: ({ active }) => {
        const { key, status } = cardOf(active);
        return t('drag.lifted', { key, column: nameOf(boardColumnOf(status)) });
      },
      onDragOver: ({ active, over }) =>
        over
          ? t('drag.over', { key: cardOf(active).key, column: nameOf(over.id as BoardStatus) })
          : undefined,
      onDragEnd: ({ active, over }) => (over ? dropped(active, over) : cancelled(active)),
      onDragCancel: ({ active }) => cancelled(active),
    },
    screenReaderInstructions: { draggable: t('drag.instructions') },
  };
}
