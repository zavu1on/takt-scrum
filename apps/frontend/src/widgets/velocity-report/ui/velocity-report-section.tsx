import type { VelocityReportResponse } from '@takt/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { displayVelocity } from '@/entities/sprint';
import { VelocityChart } from './velocity-chart';
import { VelocityLegend } from './velocity-legend';
import { VelocityNotes } from './velocity-notes';
import { VelocityTable } from './velocity-table';

/** The «Velocity» section of the reports. The report must have at least one sprint. */
export function VelocityReportSection({ report }: { report: VelocityReportResponse }) {
  const { t } = useTranslation('reports');
  const titleId = useId();
  const average = t('velocity.average', {
    count: report.sprints.length,
    points: displayVelocity(report.average),
  });
  const last = report.sprints.at(-1)!;
  const description = t('velocity.description', {
    average,
    name: last.name,
    committed: last.committedPoints,
    completed: last.completedPoints,
  });
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h3 id={titleId} className="font-display text-lg leading-tight font-bold">
        {t('velocity.title')}
      </h3>
      <p>{average}</p>
      <VelocityChart
        sprints={report.sprints}
        // A report with sprints always has an average.
        average={report.average!}
        description={description}
      />
      <VelocityLegend />
      <p className="text-sm text-muted-foreground">{t('velocity.explanation')}</p>
      <VelocityNotes sprints={report.sprints} />
      <VelocityTable sprints={report.sprints} />
    </section>
  );
}
