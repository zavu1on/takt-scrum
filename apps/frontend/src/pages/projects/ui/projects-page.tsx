import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { organizationQuery, useCurrentOrganization } from '@/entities/organization';
import { canCreateProjects, projectsQuery } from '@/entities/project';
import { CreateProjectDialog } from '@/features/create-project';
import { ProjectList, type ProjectListTab } from '@/widgets/project-list';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

function parseTab(value: string | null): ProjectListTab {
  return value === 'favorites' || value === 'archived' ? value : 'recent';
}

/** `/o/:orgSlug/projects`: the projects of the organization in three tabs. The tab lives in `?tab=`. */
export function ProjectsPage() {
  const { t } = useTranslation('projects');
  const { organization } = useCurrentOrganization();
  const [params, setParams] = useSearchParams();
  const [isDialogOpen, setDialogOpen] = useState(false);
  const { data: details } = useQuery({
    ...organizationQuery(organization?.id ?? ''),
    enabled: Boolean(organization),
  });
  const { data: projects } = useQuery({
    ...projectsQuery(organization?.id ?? ''),
    enabled: Boolean(organization),
  });

  if (!organization) {
    return (
      <section aria-busy="true" className="mx-auto w-full max-w-5xl px-4 py-8 md:px-6">
        <Skeleton className="h-10 w-2/3 max-w-md" />
      </section>
    );
  }

  const canCreate = details
    ? canCreateProjects(organization.role, details.membersCanCreateProjects)
    : false;
  const createButton = canCreate ? (
    <Button onClick={() => setDialogOpen(true)}>
      <Plus data-icon="inline-start" />
      <span className="max-md:sr-only">{t('createProject')}</span>
    </Button>
  ) : null;

  return (
    <section className="mx-auto flex w-full max-w-5xl animate-in flex-col gap-6 px-4 py-8 fade-in duration-(--duration-micro) md:px-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
          {t('title')}
        </h1>
        {/* The empty state of an organization without projects carries its own button. */}
        {projects?.length !== 0 && createButton}
      </div>
      <ProjectList
        organization={organization}
        tab={parseTab(params.get('tab'))}
        onTabChange={(tab) => setParams(tab === 'recent' ? {} : { tab })}
        createAction={createButton}
      />
      {canCreate && (
        <CreateProjectDialog
          organization={organization}
          open={isDialogOpen}
          onOpenChange={setDialogOpen}
        />
      )}
    </section>
  );
}
