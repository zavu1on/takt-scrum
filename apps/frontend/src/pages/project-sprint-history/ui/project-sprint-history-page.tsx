import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { sprintHistoryQuery, startedSprintsQuery } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { ReportsEmpty } from '@/widgets/reports-shell';
import { SprintHistory } from '@/widgets/sprint-history';

function SprintHistorySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex flex-col gap-1 rounded-lg border px-4 pt-1.5 pb-4">
          {/* As high as the link of the name. */}
          <div className="-mb-1 flex h-11 items-center">
            <Skeleton className="h-5.5 w-40" />
          </div>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** `/o/:orgSlug/p/:projectKey/sprints`: the history of the completed sprints. */
export function ProjectSprintHistoryPage() {
  const { t } = useTranslation('sprints');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const titleId = useId();
  const history = useQuery({
    ...sprintHistoryQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  const isEmpty = history.data?.sprints.length === 0;
  // Only an empty history needs them: they tell which of the two texts to show.
  const started = useQuery({
    ...startedSprintsQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization) && isEmpty,
  });
  const { t: tReports } = useTranslation('reports');
  const failed = (isEmpty ? [history, started] : [history]).filter((query) => query.isError);
  const hasFailed = failed.length > 0;
  if (!organization) return null;
  if (isEmpty && !hasFailed && started.data?.sprints.length === 0) {
    return <ReportsEmpty>{tReports('empty')}</ReportsEmpty>;
  }
  // An empty history says nothing until the started sprints are known.
  const waiting = isEmpty && !started.data;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h3 id={titleId} className="font-display text-lg leading-tight font-bold">
        {t('history.title')}
      </h3>
      {hasFailed && (
        <Alert variant="destructive">
          <AlertTitle>{t('history.error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => failed.forEach((query) => void query.refetch())}
            >
              {t('history.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {history.data && !waiting
        ? // After a failed refetch an empty list may be out of date, so only the error is shown.
          !(hasFailed && isEmpty) && (
            <SprintHistory items={history.data.sprints} labelledBy={titleId} />
          )
        : !hasFailed && <SprintHistorySkeleton />}
    </section>
  );
}
