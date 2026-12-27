import type { SprintBurndownResponse } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ScopeChangeItem } from '@/entities/sprint';
import { formatCalendarDay } from '@/shared/lib/format-date';

type ScopeChange = SprintBurndownResponse['scopeChanges'][number];

/** The entries of one organization day with the day as their heading. */
function ScopeChangeDay({ date, changes }: { date: string; changes: ScopeChange[] }) {
  const { i18n } = useTranslation();
  const headingId = useId();
  return (
    <div>
      <h5 id={headingId} className="text-sm font-medium text-muted-foreground">
        <time dateTime={date}>{formatCalendarDay(date, i18n.language)}</time>
      </h5>
      <ul aria-labelledby={headingId} className="divide-y">
        {changes.map((change) => (
          <ScopeChangeItem key={change.id} change={change} />
        ))}
      </ul>
    </div>
  );
}

/** The scope changes of the sprint by days, in the order of the server: from the oldest. */
export function BurndownScopeChanges({ changes }: { changes: ScopeChange[] }) {
  const { t } = useTranslation('reports');
  const headingId = useId();
  // The day comes from the server, as the time of an entry is shown in the zone of the user.
  const days = new Map<string, ScopeChange[]>();
  for (const change of changes) {
    const day = days.get(change.date);
    if (day) day.push(change);
    else days.set(change.date, [change]);
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h4 id={headingId} className="font-display text-base leading-tight font-bold">
        {t('burndown.scopeChanges.title')}
      </h4>
      {changes.length === 0 ? (
        <p>{t('burndown.scopeChanges.empty')}</p>
      ) : (
        [...days].map(([date, entries]) => (
          <ScopeChangeDay key={date} date={date} changes={entries} />
        ))
      )}
    </section>
  );
}
