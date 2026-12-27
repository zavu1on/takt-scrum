import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { startedSprintsQuery } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { SprintBurndownSection } from '@/widgets/sprint-burndown';

function ReportsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-48 w-full sm:h-64" />
    </div>
  );
}

/** `/o/:orgSlug/p/:projectKey/reports`: the reports of the project. */
export function ProjectReportsPage() {
  const { t } = useTranslation('reports');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const [searchParams, setSearchParams] = useSearchParams();
  const started = useQuery({
    ...startedSprintsQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  if (!organization) return null;
  const sprints = started.data?.sprints;
  const chosen = searchParams.get('sprint');
  // Without a choice the first one is shown: the active sprint, else the last completed one.
  const sprint =
    chosen === null ? sprints?.[0] : sprints?.find(({ number }) => String(number) === chosen);
  // A new history entry, so «Back» returns to the sprint before.
  const selectSprint = (number: number) =>
    setSearchParams((params) => {
      params.set('sprint', String(number));
      return params;
    });
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
      <h2 className="font-display text-xl leading-tight font-bold">{t('title')}</h2>
      {started.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void started.refetch()}>
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {sprints === undefined ? (
        !started.isError && <ReportsSkeleton />
      ) : sprints.length > 0 ? (
        <SprintBurndownSection
          orgId={organization.id}
          projectKey={projectKey}
          sprints={sprints}
          sprint={sprint}
          onSelect={selectSprint}
        />
      ) : (
        // After a failed refetch an empty list may be out of date, so only the error is shown.
        !started.isError && (
          <div className="rounded-lg border border-dashed p-6">
            <p className="font-display text-xl leading-tight font-bold">{t('empty')}</p>
          </div>
        )
      )}
    </div>
  );
}
