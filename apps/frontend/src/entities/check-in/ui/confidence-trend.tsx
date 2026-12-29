import type { ConfidenceTrendDay } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { formatAverage } from '@/shared/lib/format-average';
import { Progress } from '@/shared/ui/progress';

interface ConfidenceTrendProps {
  days: ConfidenceTrendDay[];
  /** The text that stands in place of a trend without days. */
  emptyText: string;
}

/** The average confidence of each day of the trend, from the earliest one. */
export function ConfidenceTrend({ days, emptyText }: ConfidenceTrendProps) {
  const { t, i18n } = useTranslation('checkIns');
  const headingId = useId();
  // The date is a calendar day, so the time zone of the browser must not move it.
  const dayFormat = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return (
    <div className="flex flex-col gap-2">
      <h4 id={headingId} className="font-medium">
        {t('digest.trend')}
      </h4>
      {days.length === 0 ? (
        <p>{emptyText}</p>
      ) : (
        <ul aria-labelledby={headingId} className="flex flex-col gap-2">
          {days.map(({ date, averageConfidence }) => (
            <li key={date} className="flex items-center gap-3 text-sm">
              <time dateTime={date} className="w-16 shrink-0 text-muted-foreground">
                {dayFormat.format(new Date(`${date}T00:00:00Z`))}
              </time>
              <Progress aria-hidden value={averageConfidence ?? 0} max={5} className="h-2 flex-1" />
              <span className="w-8 shrink-0 text-right tabular-nums">
                {averageConfidence === null ? (
                  <>
                    <span aria-hidden="true">{t('digest.noDayAverage')}</span>
                    <span className="sr-only">{t('digest.noCheckIns')}</span>
                  </>
                ) : (
                  formatAverage(averageConfidence, i18n.language)
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
