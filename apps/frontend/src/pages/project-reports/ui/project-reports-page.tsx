import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { startedSprintsQuery } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { ReportsEmpty } from '@/widgets/reports-shell';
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
  // The cached list may be older than the start of a sprint. So while it is empty or lacks the
  // chosen sprint, it proves nothing until it is read again successfully.
  const checking = !sprint && started.isFetching;
  // The error of an earlier read is kept during a refetch and would hide that a retry runs.
  const failed = started.isError && !checking;
  // A new history entry, so «Back» returns to the sprint before.
  const selectSprint = (number: number) =>
    setSearchParams((params) => {
      params.set('sprint', String(number));
      return params;
    });
  return (
    <>
      {failed && (
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void started.refetch()}>
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!sprint && failed ? null : checking || sprints === undefined ? (
        <ReportsSkeleton />
      ) : sprints.length > 0 ? (
        <SprintBurndownSection
          orgId={organization.id}
          projectKey={projectKey}
          sprints={sprints}
          sprint={sprint}
          onSelect={selectSprint}
        />
      ) : (
        <ReportsEmpty>{t('empty')}</ReportsEmpty>
      )}
    </>
  );
}
