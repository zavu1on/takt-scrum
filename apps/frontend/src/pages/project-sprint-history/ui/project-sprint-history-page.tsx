import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { sprintHistoryQuery } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { SprintHistory } from '@/widgets/sprint-history';

function SprintHistorySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex flex-col gap-1 rounded-lg border p-4">
          <Skeleton className="h-5.5 w-40" />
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
  if (!organization) return null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
      <h2 id={titleId} className="font-display text-xl leading-tight font-bold">
        {t('history.title')}
      </h2>
      {history.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t('history.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void history.refetch()}>
              {t('history.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {history.data
        ? // After a failed refetch an empty list may be out of date, so only the error is shown.
          !(history.isError && history.data.sprints.length === 0) && (
            <SprintHistory items={history.data.sprints} labelledBy={titleId} />
          )
        : !history.isError && <SprintHistorySkeleton />}
    </div>
  );
}
