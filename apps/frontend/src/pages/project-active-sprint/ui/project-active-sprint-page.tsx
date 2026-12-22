import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router';
import { boardQuery } from '@/entities/issue';
import { useCurrentOrganization } from '@/entities/organization';
import { NoActiveSprint } from '@/entities/sprint';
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
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
      {board.isError && !board.data ? (
        <Alert variant="destructive">
          <AlertTitle>{t('overview.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void board.refetch()}>
              {t('overview.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : board.data ? (
        <NoActiveSprint />
      ) : (
        <div aria-busy="true">
          <Skeleton className="h-32" />
        </div>
      )}
    </div>
  );
}
