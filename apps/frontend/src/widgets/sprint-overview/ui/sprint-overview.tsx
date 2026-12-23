import type { SprintOverviewResponse } from '@takt/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SprintHistoryLink } from '@/entities/sprint';
import { CompleteSprintButton } from '@/features/complete-sprint';
import { Button } from '@/shared/ui/button';
import { ReadinessChecklist } from './readiness-checklist';
import { SprintOverviewHeader } from './sprint-overview-header';
import { SprintProgressBars } from './sprint-progress-bars';
import { SprintScopeChanges } from './sprint-scope-changes';

interface SprintOverviewProps {
  organizationId: string;
  projectKey: string;
  /** Tells whether the user has the `manage_sprints` permission. */
  canManage: boolean;
  overview: SprintOverviewResponse;
  /** The time zone of the organization. */
  timeZone: string;
}

/** The page of one sprint. The status of the sprint decides which blocks it has. */
export function SprintOverview({
  organizationId,
  projectKey,
  canManage,
  overview,
  timeZone,
}: SprintOverviewProps) {
  const { t } = useTranslation('sprints');
  const { sprint, progress } = overview;
  // A refetch can complete the sprint while the completion dialog is open. The button holds that
  // dialog, so it stays until the dialog closes and reports what has happened.
  const [completing, setCompleting] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <SprintHistoryLink className="self-end" />
        <SprintOverviewHeader sprint={sprint} timeZone={timeZone} />
      </div>
      {sprint.status === 'completed' && (
        <p className="font-medium">
          {t('overview.result', {
            committed: sprint.committedPoints ?? 0,
            completed: overview.completedPoints ?? 0,
          })}
        </p>
      )}
      {sprint.status === 'active' && progress && <SprintProgressBars progress={progress} />}
      {(sprint.status === 'active' || completing) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link to="../board">{t('overview.openBoard')}</Link>
          </Button>
          {canManage && (
            <CompleteSprintButton
              organizationId={organizationId}
              projectKey={projectKey}
              sprint={sprint}
              onOpenChange={setCompleting}
              // The page is already the one of this sprint, and it reads the new status itself.
              onCompleted={() => {}}
            />
          )}
        </div>
      )}
      {sprint.status === 'planned' ? (
        <ReadinessChecklist overview={overview} />
      ) : (
        <SprintScopeChanges overview={overview} />
      )}
    </div>
  );
}
