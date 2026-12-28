import type { VelocityReportSprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';

/** Says why the chart has zeros when the sprints have no story points at all. */
export function VelocityNotes({ sprints }: { sprints: VelocityReportSprint[] }) {
  const { t } = useTranslation('reports');
  const count = sprints.filter(
    ({ committedPoints, completedPoints }) => committedPoints === 0 && completedPoints === 0,
  ).length;
  if (count === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {count === sprints.length
        ? t('velocity.notes.noPoints')
        : t('velocity.notes.somePoints', { count })}
    </p>
  );
}
