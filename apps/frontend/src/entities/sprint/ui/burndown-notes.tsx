import type { SprintBurndownResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';

/**
 * Says why the chart counts issues, or how missing estimates change the SP it counts.
 * Shows nothing for a chart in SP when all issues are estimated.
 */
export function BurndownNotes({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t } = useTranslation('reports');
  const { unit, unestimatedIssues } = burndown;
  if (unit === 'points' && unestimatedIssues === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {unit === 'points'
        ? t('burndown.notes.unestimated', { count: unestimatedIssues })
        : // Counted by issues with nothing unestimated means that no issue is left.
          t(`burndown.notes.${unestimatedIssues === 0 ? 'noIssuesLeft' : 'notEstimated'}`)}
    </p>
  );
}
