import type { SprintOverviewResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';
import { ReadinessChecklist } from './readiness-checklist';
import { SprintOverviewHeader } from './sprint-overview-header';
import { SprintProgressBars } from './sprint-progress-bars';
import { SprintScopeChanges } from './sprint-scope-changes';

interface SprintOverviewProps {
  overview: SprintOverviewResponse;
  /** The time zone of the organization. */
  timeZone: string;
}

/** The page of one sprint. The status of the sprint decides which blocks it has. */
export function SprintOverview({ overview, timeZone }: SprintOverviewProps) {
  const { t } = useTranslation('sprints');
  const { sprint, progress } = overview;
  return (
    <div className="flex flex-col gap-6">
      <SprintOverviewHeader sprint={sprint} timeZone={timeZone} />
      {sprint.status === 'completed' && (
        <p className="font-medium">
          {t('overview.result', {
            committed: sprint.committedPoints ?? 0,
            completed: overview.completedPoints ?? 0,
          })}
        </p>
      )}
      {sprint.status === 'active' && progress && <SprintProgressBars progress={progress} />}
      {sprint.status === 'active' && (
        <Button asChild className="self-start">
          <Link to="../board">{t('overview.openBoard')}</Link>
        </Button>
      )}
      {sprint.status === 'planned' ? (
        <ReadinessChecklist overview={overview} />
      ) : (
        <SprintScopeChanges overview={overview} />
      )}
    </div>
  );
}
