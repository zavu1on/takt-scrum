import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardStatus } from '@takt/contracts';
import { Badge } from '@/shared/ui/badge';

interface BoardColumnProps {
  status: BoardStatus;
  /** The number of the visible cards. */
  shown: number;
  /** The number of all cards of the column, hidden ones too. */
  count: number;
  isFiltered: boolean;
  children: ReactNode;
}

/** A column of the board: its name, the number of cards and the visible cards. */
export function BoardColumn({ status, shown, count, isFiltered, children }: BoardColumnProps) {
  const { t } = useTranslation(['issue', 'board']);
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg bg-muted/50 p-3"
    >
      <h3 id={headingId} className="flex items-center gap-2 text-sm font-semibold">
        {t(`status.${status}`)}{' '}
        <Badge variant="secondary">
          {isFiltered ? t('board:columns.filtered', { shown, count }) : count}
        </Badge>
      </h3>
      <ul className="flex min-h-24 flex-col gap-2">{children}</ul>
    </section>
  );
}
