import type { SprintReport as Report } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { sprintReportRows, type SprintReportRowId } from '@/entities/sprint';
import { SprintReportRow } from './sprint-report-row';

/** The two groups. The sums of both are equal, which the report has to show. */
const GROUPS = [
  { id: 'entered', rows: ['committed', 'added', 'estimateChange'] },
  { id: 'ended', rows: ['completed', 'carriedOver', 'removed'] },
] as const satisfies readonly { id: string; rows: readonly SprintReportRowId[] }[];

/** A change of the sum always shows its sign, with U+2212 as the minus. 0 has no sign. */
function formatChange(points: number) {
  if (points === 0) return '0';
  return `${points > 0 ? '+' : '\u2212'}${Math.abs(points)}`;
}

/** The report of a completed sprint: what went into it and how that ended. */
export function SprintReport({ report }: { report: Report }) {
  const { t } = useTranslation('sprints');
  const headingId = useId();
  const { points } = report;
  const rows = sprintReportRows(report);
  const estimate = (value: number | null) =>
    value === null ? t('report.noEstimate') : t('report.points', { points: value });
  const details = (row: SprintReportRowId, issue: Report['issues'][number]) => {
    // What went in counts by the first estimate, what came out by the last one.
    if (row === 'committed' || row === 'added') {
      return [estimate(issue.firstPoints), t(`report.outcomes.${issue.outcome}`)];
    }
    if (row === 'estimateChange') {
      return [
        t('report.estimatePair', {
          before: issue.firstPoints ?? '\u2014',
          after: issue.lastPoints ?? '\u2014',
        }),
      ];
    }
    return [estimate(issue.lastPoints)];
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
        {t('report.title')}
      </h3>
      <div className="grid gap-4 md:grid-cols-2">
        {GROUPS.map((group) => (
          <div key={group.id} className="flex min-w-0 flex-col gap-1">
            <h4 className="font-medium">
              {t(`report.${group.id}`, {
                points: group.rows.reduce((sum, id) => sum + points[id], 0),
              })}
            </h4>
            <ul className="divide-y">
              {group.rows.map((id) => (
                <SprintReportRow
                  key={id}
                  label={t('report.row', {
                    name: t(`report.rows.${id}`),
                    issues: t('report.issues', { count: rows[id].length }),
                    points: id === 'estimateChange' ? formatChange(points[id]) : points[id],
                  })}
                  issues={rows[id]}
                  details={(issue) => details(id, issue)}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{t('report.estimates')}</p>
    </section>
  );
}
