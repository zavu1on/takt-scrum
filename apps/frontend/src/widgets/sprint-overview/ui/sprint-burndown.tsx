import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  BurndownNotes,
  BurndownReadingLine,
  SprintBurndownChart,
  sprintBurndownQuery,
} from '@/entities/sprint';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

/** Stands in for the line with the numbers, the chart and its dates. */
function BurndownSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <Skeleton className="h-6 w-full max-w-md" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-4 w-full" />
    </div>
  );
}

interface SprintBurndownProps {
  organizationId: string;
  projectKey: string;
  sprintNumber: number;
}

/** The numbers and the chart of the burndown, or what stands in for them. */
function BurndownContent({ organizationId, projectKey, sprintNumber }: SprintBurndownProps) {
  const { t } = useTranslation('reports');
  const burndown = useQuery(sprintBurndownQuery(organizationId, projectKey, sprintNumber));
  // A retry cannot make the sprint shorter, so there is no button, even over an old chart.
  if (
    burndown.error instanceof ApiRequestError &&
    burndown.error.apiError.code === 'SPRINT_TOO_LONG'
  ) {
    return <p>{t('burndown.tooLong')}</p>;
  }
  // A failed refetch keeps the loaded chart on the screen.
  if (burndown.data) {
    return (
      <>
        <BurndownReadingLine burndown={burndown.data} />
        <SprintBurndownChart burndown={burndown.data} compact />
        <BurndownNotes burndown={burndown.data} />
      </>
    );
  }
  if (!burndown.error) return <BurndownSkeleton />;
  return (
    <Alert variant="destructive">
      <AlertTitle>{t('burndown.error.title')}</AlertTitle>
      <AlertDescription>
        <Button variant="outline" size="sm" onClick={() => void burndown.refetch()}>
          {t('burndown.error.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** The section of the burndown of an active sprint. It loads apart from the rest of the page. */
export function SprintBurndown({ organizationId, projectKey, sprintNumber }: SprintBurndownProps) {
  const { t } = useTranslation('reports');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      {/* On a narrow screen the link wraps under the heading. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
          {t('burndown.title')}
        </h3>
        <Button asChild variant="link" size="sm" className="h-auto px-0">
          {/* The number keeps the link on this sprint after its completion. */}
          <Link to={`../reports?sprint=${sprintNumber}`}>{t('burndown.full')}</Link>
        </Button>
      </div>
      <BurndownContent
        organizationId={organizationId}
        projectKey={projectKey}
        sprintNumber={sprintNumber}
      />
    </section>
  );
}
