import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router';
import { boardQuery } from '@/entities/issue';
import { useCurrentOrganization } from '@/entities/organization';
import { NoActiveSprint, SprintHistoryLink } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

/**
 * `/o/:orgSlug/p/:projectKey/sprints/active`: replaces the address with the page of the active
 * sprint, or says that there is none. The board already answers which sprint is active.
 */
export function ProjectActiveSprintPage() {
  const { t } = useTranslation('sprints');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const board = useQuery({
    ...boardQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  const sprint = board.data?.sprint;
  if (sprint) return <Navigate to={`../sprints/${sprint.number}`} replace />;
  if (!organization) return null;
  // The cached answer may be old: the sprint could have started after it was loaded. So the page
  // says «no sprint» or shows an error only after a request made since it was opened. Unlike
  // `isFetching`, this flag does not bring the skeleton back on a background refetch.
  const settled = board.isFetchedAfterMount;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
      {settled && board.isError ? (
        <Alert variant="destructive">
          <AlertTitle>{t('overview.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void board.refetch()}>
              {t('overview.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : settled && board.data ? (
        <div className="flex flex-col items-start gap-3">
          <SprintHistoryLink className="self-end" />
          <div className="self-stretch">
            <NoActiveSprint />
          </div>
        </div>
      ) : (
        <div aria-busy="true">
          <Skeleton className="h-32" />
        </div>
      )}
    </div>
  );
}
