import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { organizationQuery, useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery } from '@/entities/project';
import { sprintOverviewQuery } from '@/entities/sprint';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { SprintOverview } from '@/widgets/sprint-overview';

// The same rule as the API has. Any other segment may match another route there, like `defaults`.
const SPRINT_NUMBER_PATTERN = /^[1-9]\d{0,8}$/;

function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">{children}</div>
  );
}

function SprintSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-5 w-2/3" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
      <Skeleton className="h-32" />
    </div>
  );
}

function SprintNotFound() {
  const { t } = useTranslation('sprints');
  return (
    <section className="flex flex-col items-start gap-4">
      <h2 className="font-display text-xl leading-tight font-bold">
        {t('overview.notFound.title')}
      </h2>
      <Button asChild>
        <Link to="../backlog">{t('overview.notFound.toBacklog')}</Link>
      </Button>
    </section>
  );
}

/** `/o/:orgSlug/p/:projectKey/sprints/:sprintNumber`: the page of one sprint. */
export function ProjectSprintPage() {
  const { t } = useTranslation('sprints');
  const { projectKey = '', sprintNumber = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const organizationId = organization?.id ?? '';
  const enabled = Boolean(organization);
  const detail = useQuery({ ...organizationQuery(organizationId), enabled });
  const { data: project } = useQuery({ ...projectQuery(organizationId, projectKey), enabled });
  const isSprintNumber = SPRINT_NUMBER_PATTERN.test(sprintNumber);
  const overview = useQuery({
    ...sprintOverviewQuery(organizationId, projectKey, sprintNumber),
    enabled: enabled && isSprintNumber,
  });
  if (!organization) return null;
  const unknown = overview.error instanceof ApiRequestError && overview.error.status === 404;
  if (!isSprintNumber || unknown) {
    return (
      <PageContainer>
        <SprintNotFound />
      </PageContainer>
    );
  }
  // The page needs both: the sprint, and the time zone of the organization for the days left.
  const failed = [detail, overview].filter((query) => query.error && !query.data);
  return (
    <PageContainer>
      {failed.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{t('overview.error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => failed.forEach((query) => void query.refetch())}
            >
              {t('overview.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : overview.data && detail.data ? (
        <SprintOverview
          // A history jump between two cached sprints would otherwise keep the open dialogs.
          key={overview.data.sprint.id}
          organizationId={organizationId}
          projectKey={projectKey}
          canManage={hasProjectPermission(project, 'manage_sprints')}
          canCheckIn={hasProjectPermission(project, 'check_in')}
          overview={overview.data}
          timeZone={detail.data.timezone}
        />
      ) : (
        <SprintSkeleton />
      )}
    </PageContainer>
  );
}
