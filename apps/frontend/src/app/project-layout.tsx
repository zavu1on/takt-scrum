import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { projectQuery } from '@/entities/project';
import { useRecordProjectVisit } from '@/features/record-project-visit';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { ProjectHeader, ProjectHeaderSkeleton } from '@/widgets/project-header';

function ProjectNotFound({ slug }: { slug: string }) {
  const { t } = useTranslation('projects');
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-start gap-4 px-4 py-8 md:px-6">
      <h1 className="font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
        {t('project.notFound.title')}
      </h1>
      <p className="text-muted-foreground">{t('project.notFound.description')}</p>
      <Button asChild>
        <Link to={`/o/${slug}/projects`}>{t('project.notFound.action')}</Link>
      </Button>
    </section>
  );
}

/** Layout of `/o/:orgSlug/p/:projectKey/*`: loads the project, records the opening and shows the header. */
export function ProjectLayout() {
  const { t } = useTranslation('projects');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const {
    data: project,
    error,
    refetch,
    isPending,
  } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  useRecordProjectVisit(organization?.id, project);

  if (!organization) return null;
  if (error instanceof ApiRequestError && error.status === 404) {
    return <ProjectNotFound slug={organization.slug} />;
  }
  if (error) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-6">
        <Alert variant="destructive">
          <AlertTitle>{t('project.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              {t('list.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  if (isPending || !project) return <ProjectHeaderSkeleton />;
  return (
    <>
      <ProjectHeader organization={organization} project={project} />
      <Outlet />
    </>
  );
}
