import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery } from '@/entities/project';
import { BacklogSection } from '@/widgets/backlog-section';

/** `/o/:orgSlug/p/:projectKey/backlog`: the backlog section of the project. */
export function ProjectBacklogPage() {
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const { data: project } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  if (!organization) return null;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6">
      <BacklogSection
        organizationId={organization.id}
        projectKey={projectKey}
        canCreate={hasProjectPermission(project, 'edit_issues')}
        canRank={hasProjectPermission(project, 'rank_backlog')}
      />
    </div>
  );
}
