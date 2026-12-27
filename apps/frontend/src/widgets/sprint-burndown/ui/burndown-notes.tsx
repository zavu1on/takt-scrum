import type { SprintBurndownResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';

/** Says how missing estimates change what the chart counts. Shows nothing when all are estimated. */
export function BurndownNotes({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t } = useTranslation('reports');
  const { unit, unestimatedIssues } = burndown;
  // An empty sprint is also counted by issues, but it has nothing to estimate.
  if (unestimatedIssues === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {unit === 'issues'
        ? t('burndown.notes.notEstimated')
        : t('burndown.notes.unestimated', { count: unestimatedIssues })}
    </p>
  );
}
