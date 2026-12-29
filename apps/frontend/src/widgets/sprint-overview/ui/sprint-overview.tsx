import type { SprintOverviewResponse } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MyCheckIn, myCheckInQuery } from '@/entities/check-in';
import { PulseReadingLine } from '@/entities/pulse';
import { SprintHistoryLink, SprintProgressBars } from '@/entities/sprint';
import { CompleteSprintButton } from '@/features/complete-sprint';
import { CheckInButton } from '@/features/send-check-in';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { CheckInDigest } from './check-in-digest';
import { ReadinessChecklist } from './readiness-checklist';
import { SprintBurndown } from './sprint-burndown';
import { SprintOverviewHeader } from './sprint-overview-header';
import { SprintPulse } from './sprint-pulse';
import { SprintReport } from './sprint-report';
import { SprintRetro } from './sprint-retro';
import { SprintScopeChanges } from './sprint-scope-changes';

interface SprintOverviewProps {
  organizationId: string;
  projectKey: string;
  /** Tells whether the user has the `manage_sprints` permission. */
  canManage: boolean;
  /** Tells whether the user has the `check_in` permission. */
  canCheckIn: boolean;
  /** Tells whether the user has the `join_retro` permission. */
  canJoinRetro: boolean;
  overview: SprintOverviewResponse;
  /** The time zone of the organization. */
  timeZone: string;
}

/** The page of one sprint. The status of the sprint decides which blocks it has. */
export function SprintOverview({
  organizationId,
  projectKey,
  canManage,
  canCheckIn,
  canJoinRetro,
  overview,
  timeZone,
}: SprintOverviewProps) {
  const { t } = useTranslation('sprints');
  const { sprint, progress } = overview;
  // A refetch can complete the sprint while the completion dialog is open. The button holds that
  // dialog, so it stays until the dialog closes and reports what has happened.
  const [completing, setCompleting] = useState(false);
  const checksIn = canCheckIn && sprint.status === 'active';
  const mine = useQuery({
    ...myCheckInQuery(organizationId, projectKey, sprint.id),
    enabled: checksIn,
  });
  // A refetch can forbid the check-in while the form is open. The button holds the dialog, so it
  // stays until the dialog closes, or the typed answers would disappear.
  const [checkingIn, setCheckingIn] = useState(false);
  const showCheckIn = checkingIn || (checksIn && mine.data?.canCheckIn === true);
  const answers = checksIn ? mine.data?.checkIn : null;
  // The answers take the place of the button, so the focus moves to their heading. They may arrive
  // only after the dialog has closed.
  const answersHeading = useRef<HTMLHeadingElement>(null);
  const focusAnswers = useRef(false);
  useEffect(() => {
    if (!focusAnswers.current || showCheckIn || !answersHeading.current) return;
    focusAnswers.current = false;
    answersHeading.current.focus();
  }, [showCheckIn, answers]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <SprintHistoryLink className="self-end" />
        <SprintOverviewHeader sprint={sprint} timeZone={timeZone} />
      </div>
      {sprint.status === 'completed' && (
        <div className="flex flex-col gap-2">
          <p className="font-medium">
            {t('overview.result', {
              committed: sprint.committedPoints ?? 0,
              completed: overview.completedPoints ?? 0,
            })}
          </p>
          <PulseReadingLine reading={overview.finalPulse} />
        </div>
      )}
      {sprint.status === 'completed' && (
        <SprintRetro
          organizationId={organizationId}
          projectKey={projectKey}
          sprintNumber={sprint.number}
          canJoin={canJoinRetro}
        />
      )}
      {sprint.status === 'active' && (
        <SprintPulse
          organizationId={organizationId}
          projectKey={projectKey}
          sprintId={sprint.id}
          issueHref={(key) => `../issues/${key}`}
        />
      )}
      {sprint.status === 'active' && progress && <SprintProgressBars progress={progress} />}
      {(sprint.status === 'active' || completing || checkingIn) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link to="../board">{t('overview.openBoard')}</Link>
          </Button>
          {checksIn && mine.isPending && (
            <div aria-busy="true">
              <Skeleton className="h-7 w-20" />
            </div>
          )}
          {showCheckIn && (
            <CheckInButton
              organizationId={organizationId}
              projectKey={projectKey}
              sprint={sprint}
              onOpenChange={setCheckingIn}
              onSent={() => {
                focusAnswers.current = true;
              }}
            />
          )}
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
      {answers && (
        <MyCheckIn
          checkIn={answers}
          issueHref={(key) => `../issues/${key}`}
          headingRef={answersHeading}
        />
      )}
      {sprint.status === 'active' && (
        <SprintBurndown
          organizationId={organizationId}
          projectKey={projectKey}
          sprintNumber={sprint.number}
        />
      )}
      {sprint.status === 'active' && (
        <CheckInDigest
          organizationId={organizationId}
          projectKey={projectKey}
          sprintId={sprint.id}
          issueHref={(key) => `../issues/${key}`}
        />
      )}
      {overview.report && <SprintReport report={overview.report} />}
      {sprint.status === 'planned' ? (
        <ReadinessChecklist overview={overview} />
      ) : (
        <SprintScopeChanges overview={overview} />
      )}
    </div>
  );
}
