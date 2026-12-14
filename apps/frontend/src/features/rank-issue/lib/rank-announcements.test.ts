import { i18n } from '@/shared/i18n';
import { rankAnnouncements } from './rank-announcements';

const t = i18n.getFixedT('ru', 'backlog');

/** Builds the event data of dnd-kit: the issue key and its place in the sortable list. */
function item(id: string, key: string, index: number, total = 3) {
  return {
    id,
    data: { current: { key, sortable: { index, items: Array.from({ length: total }, String) } } },
  };
}

describe('rankAnnouncements', () => {
  const { announcements } = rankAnnouncements(t);

  it('announces the lift with the position', () => {
    expect(announcements.onDragStart?.({ active: item('c', 'TKT-3', 2) } as never)).toBe(
      'Задача TKT-3 поднята, позиция 3 из 3',
    );
  });

  it('announces the drop on the first place', () => {
    expect(
      announcements.onDragEnd?.({
        active: item('c', 'TKT-3', 2),
        over: item('a', 'TKT-1', 0),
      } as never),
    ).toBe('Задача TKT-3 перемещена на позицию 1 из 3');
  });

  it('announces the cancel', () => {
    expect(announcements.onDragCancel?.({ active: item('c', 'TKT-3', 2) } as never)).toBe(
      'Перемещение TKT-3 отменено',
    );
  });

  it('gives the instructions for the keyboard', () => {
    expect(rankAnnouncements(t).screenReaderInstructions.draggable).toBe(
      'Нажмите пробел, чтобы поднять задачу, стрелки, чтобы переместить, пробел, чтобы отпустить, Esc, чтобы отменить',
    );
  });
});
