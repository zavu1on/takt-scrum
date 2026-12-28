import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { startedSprintsQuery, velocityReportQuery } from '@/entities/sprint';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { ReportsEmpty } from '@/widgets/reports-shell';
import { VelocityReportSection } from '@/widgets/velocity-report';

/** Stands in for the heading, the average and the chart. */
function VelocitySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-5 w-64 max-w-full" />
      <Skeleton className="h-48 w-full sm:h-64" />
    </div>
  );
}

/** `/o/:orgSlug/p/:projectKey/reports/velocity`: the velocity of the last completed sprints. */
export function ProjectVelocityPage() {
  const { t } = useTranslation('reports');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const report = useQuery({
    ...velocityReportQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  const isEmpty = report.data?.sprints.length === 0;
  // Only an empty report needs them: they tell which of the two texts to show.
  const started = useQuery({
    ...startedSprintsQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization) && isEmpty,
  });
  if (!organization) return null;
  const failed = report.isError ? report : isEmpty && started.isError ? started : undefined;
  // After a failed refetch an empty answer may be out of date, so only the error is shown.
  const content = report.data && !isEmpty && <VelocityReportSection report={report.data} />;
  const emptyText =
    isEmpty && !failed && started.data
      ? t(started.data.sprints.length > 0 ? 'velocity.noCompleted' : 'empty')
      : undefined;
  return (
    <>
      {failed && (
        <Alert variant="destructive">
          <AlertTitle>{t('velocity.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void failed.refetch()}>
              {t('velocity.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {content ||
        (emptyText ? <ReportsEmpty>{emptyText}</ReportsEmpty> : !failed && <VelocitySkeleton />)}
    </>
  );
}
