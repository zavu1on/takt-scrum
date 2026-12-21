import type { BoardIssue } from '@takt/contracts';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { boardColumnOf, neighbourColumn } from '@/entities/issue';
import { useBoardMove } from '../ui/board-move-context';

/**
 * The key handler of a board card. `Shift+→` and `Shift+←` move the card to the next column on
 * the right or on the left, and beyond the last column nothing happens. The move is announced
 * in the live region, and the card takes the focus back in its new column.
 * @param issue The issue of the card.
 * @param canMove Tells whether the user has the `move_issues` permission.
 */
export function useBoardCardKeys(issue: Pick<BoardIssue, 'key' | 'status'>, canMove: boolean) {
  const { t } = useTranslation(['board', 'issue']);
  const { move, announce, focusRequest } = useBoardMove();

  return function onKeyDown(event: KeyboardEvent) {
    if (!canMove || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const target = neighbourColumn(
      boardColumnOf(issue.status),
      event.key === 'ArrowRight' ? 'right' : 'left',
    );
    if (!target) return;
    focusRequest.current = issue.key;
    move(issue.key, target);
    announce(
      t('announce.moved', { key: issue.key, column: t(`status.${target}`, { ns: 'issue' }) }),
    );
  };
}
