import type { SprintBurndownResponse } from '@takt/contracts';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCalendarDay } from '@/shared/lib/format-date';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

interface BurndownRowProps {
  /** The day, or the name of the start row. */
  label: ReactNode;
  ideal: string;
  remaining: ReactNode;
}

function BurndownRow({ label, ideal, remaining }: BurndownRowProps) {
  return (
    <TableRow>
      <TableHead scope="row" className="h-auto py-2 pl-0 font-normal">
        {label}
      </TableHead>
      <TableCell className="text-right tabular-nums">{ideal}</TableCell>
      <TableCell className="pr-0 text-right tabular-nums">{remaining}</TableCell>
    </TableRow>
  );
}

/** The ideal and the remaining work of the start and of each day up to the last known one. */
function BurndownTable({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t, i18n } = useTranslation('reports');
  const { days, start, committed, today } = burndown;
  const numberFormat = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const shown = days.slice(0, days.findLastIndex((day) => day.remaining !== null) + 1);
  return (
    <Table aria-label={t('burndown.days.table')}>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-0">{t('burndown.days.day')}</TableHead>
          <TableHead className="text-right">{t('burndown.days.ideal')}</TableHead>
          <TableHead className="pr-0 text-right">{t('burndown.days.remaining')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.flatMap(({ date, working, ideal, remaining }, index) => {
          const row = (
            <BurndownRow
              key={date}
              label={
                <>
                  <time dateTime={date}>{formatCalendarDay(date, i18n.language)}</time>
                  {!working && (
                    <span className="block text-xs text-muted-foreground">
                      {t('burndown.days.offDay')}
                    </span>
                  )}
                  {date === today && (
                    <span className="block text-xs text-muted-foreground">
                      {t('burndown.days.today')}
                    </span>
                  )}
                </>
              }
              ideal={numberFormat.format(ideal)}
              remaining={remaining ?? t('burndown.days.noData')}
            />
          );
          if (date !== start.date) return [row];
          return [
            <BurndownRow
              key="start"
              label={t('burndown.days.start')}
              // The ideal at the beginning of the day is the one of the end of the day before.
              ideal={numberFormat.format(shown[index - 1]?.ideal ?? committed)}
              remaining={start.remaining}
            />,
            row,
          ];
        })}
      </TableBody>
    </Table>
  );
}

/** The button that opens and closes the table of the burndown by day. */
export function BurndownDays({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t } = useTranslation('reports');
  const [expanded, setExpanded] = useState(false);
  const blockId = useId();
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        aria-expanded={expanded}
        aria-controls={expanded ? blockId : undefined}
        onClick={() => setExpanded((value) => !value)}
      >
        {t('burndown.days.button')}
      </Button>
      {expanded && (
        <div id={blockId}>
          <BurndownTable burndown={burndown} />
        </div>
      )}
    </div>
  );
}
