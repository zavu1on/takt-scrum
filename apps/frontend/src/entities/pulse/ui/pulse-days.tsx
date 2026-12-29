import type { PulseCardiogramDay } from '@takt/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCalendarDay } from '@/shared/lib/format-date';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { PulseZoneLabel } from './pulse-zone-label';

interface PulseDaysProps {
  days: PulseCardiogramDay[];
  /** The last day of the table: today, or the day the sprint was completed. */
  lastDay: string;
  /** The words under the date of the last day. */
  lastDayLabel: string;
}

/** The button that opens the score of each day of the sprint up to the last one. */
export function PulseDays({ days, lastDay, lastDayLabel }: PulseDaysProps) {
  const { t, i18n } = useTranslation('pulse');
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
        {t('days.button')}
      </Button>
      {expanded && (
        <div id={blockId}>
          <Table aria-label={t('days.table')}>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-0">{t('days.day')}</TableHead>
                <TableHead className="text-right">{t('days.score')}</TableHead>
                <TableHead className="pr-0">{t('days.zone')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {days
                .filter(({ date }) => date <= lastDay)
                .map(({ date, score, zone }) => (
                  <TableRow key={date}>
                    <TableHead scope="row" className="h-auto py-2 pl-0 font-normal">
                      <time dateTime={date}>{formatCalendarDay(date, i18n.language)}</time>
                      {date === lastDay && (
                        <span className="block text-xs text-muted-foreground">{lastDayLabel}</span>
                      )}
                    </TableHead>
                    <TableCell className="text-right tabular-nums">
                      {score ?? t('breakdown.noData')}
                    </TableCell>
                    <TableCell className="pr-0 whitespace-normal">
                      {zone === null ? (
                        <span aria-hidden="true">{t('days.noZone')}</span>
                      ) : (
                        <PulseZoneLabel zone={zone} />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
