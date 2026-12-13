import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { ProjectMembersTable } from '@/widgets/project-members-table';

/** `/o/:orgSlug/p/:projectKey/settings`: the settings of a project, for now its members. */
export function ProjectSettingsPage() {
  const { t } = useTranslation('projects');
  const { projectKey = '' } = useParams();
  const { organization } = useCurrentOrganization();
  if (!organization) return null;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6">
      <h2 className="font-display text-xl leading-tight font-bold md:text-2xl">
        {t('settings.title')}
      </h2>
      <section aria-labelledby="project-members-heading" className="flex flex-col gap-4">
        <h3 id="project-members-heading" className="text-lg font-semibold">
          {t('settings.membersTitle')}
        </h3>
        <ProjectMembersTable organizationId={organization.id} projectKey={projectKey} />
      </section>
    </div>
  );
}
