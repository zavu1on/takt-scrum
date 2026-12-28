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

/**
 * Repeats the shape of the report: heading, average, chart with the sprint numbers, legend,
 * explanation and table. The note about sprints without SP is usually absent, so it has no
 * placeholder. The number of sprints is not known yet, so the table always gets three rows.
 */
function VelocitySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-6 w-72 max-w-full" />
      <div className="flex flex-col gap-2 pt-5">
        <Skeleton className="h-48 w-full sm:h-64" />
        <Skeleton className="h-4 w-full" />
      </div>
      <div data-slot="velocity-legend-skeleton">
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      {/* The text takes three lines on a phone and two on wider screens. */}
      <div data-slot="velocity-explanation-skeleton">
        <Skeleton className="h-15 w-full sm:h-10" />
      </div>
      <div>
        <div data-slot="velocity-table-head-skeleton" className="flex h-10 items-center border-b">
          <Skeleton className="h-4 w-full" />
        </div>
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            data-slot="velocity-table-row-skeleton"
            className="flex h-9 items-center border-b last:border-0"
          >
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </div>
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
  const failed = (isEmpty ? [report, started] : [report]).filter((query) => query.isError);
  const hasFailed = failed.length > 0;
  // After a failed refetch an empty answer may be out of date, so only the error is shown.
  const content = report.data && !isEmpty && <VelocityReportSection report={report.data} />;
  const emptyText =
    isEmpty && !hasFailed && started.data
      ? t(started.data.sprints.length > 0 ? 'velocity.noCompleted' : 'empty')
      : undefined;
  return (
    <>
      {hasFailed && (
        <Alert variant="destructive">
          <AlertTitle>{t('velocity.error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => failed.forEach((query) => void query.refetch())}
            >
              {t('velocity.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {content ||
        (emptyText ? <ReportsEmpty>{emptyText}</ReportsEmpty> : !hasFailed && <VelocitySkeleton />)}
    </>
  );
}
