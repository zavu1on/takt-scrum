import { useQuery } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { membersQuery } from '@/entities/member';
import {
  canManage,
  organizationQuery,
  OrganizationLogo,
  useCurrentOrganization,
} from '@/entities/organization';
import { canCreateProjects, projectsQuery } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { CreateProjectDialog } from '@/features/create-project';
import { ActiveSprints } from '@/widgets/active-sprints';
import { MyIssues } from '@/widgets/my-issues';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { NoProjects } from './no-projects';

/**
 * The home of an organization: a greeting, the sections «Мои задачи» and «Активные спринты», or an
 * empty state without projects. A lone manager also sees a hint to invite colleagues.
 */
export function OrgHomePage() {
  const { organization } = useCurrentOrganization();

  if (!organization) {
    return (
      <section
        aria-busy="true"
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-6"
      >
        <Skeleton className="h-10 w-2/3 max-w-md" />
      </section>
    );
  }

  // The key drops the state of the page, like the open dialog, when the organization changes.
  return <OrganizationHome key={organization.id} organization={organization} />;
}

function OrganizationHome({
  organization,
}: {
  organization: NonNullable<ReturnType<typeof useCurrentOrganization>['organization']>;
}) {
  const { t } = useTranslation('organizations');
  const { data: user } = useCurrentUser();
  const [isDialogOpen, setDialogOpen] = useState(false);
  const detailsQuery = useQuery(organizationQuery(organization.id));
  const projectListQuery = useQuery(projectsQuery(organization.id));
  const details = detailsQuery.data;
  const projects = projectListQuery.data;
  const { data: members } = useQuery(membersQuery(organization.id));

  const showInvite = canManage(organization.role) && members?.length === 1;
  const canCreate = details
    ? canCreateProjects(organization.role, details.membersCanCreateProjects)
    : false;

  const renderContent = () => {
    if (!projects || !details) {
      const failed = [detailsQuery, projectListQuery].filter(
        (query) => !query.data && query.isError,
      );
      if (failed.length === 0) {
        return (
          <div data-testid="home-skeleton" aria-busy="true" className="flex flex-col gap-3">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
        );
      }
      return (
        <Alert variant="destructive">
          <AlertTitle>{t('home.error')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => failed.forEach((query) => void query.refetch())}
            >
              {t('home.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    if (projects.every((project) => project.archivedAt !== null)) {
      return (
        <NoProjects
          organization={organization}
          onCreate={canCreate ? () => setDialogOpen(true) : undefined}
        />
      );
    }
    return (
      <>
        <MyIssues organization={organization} />
        <ActiveSprints organization={organization} timeZone={details.timezone} />
      </>
    );
  };

  return (
    <section className="mx-auto flex w-full max-w-5xl animate-in flex-col gap-6 px-4 py-8 fade-in duration-(--duration-micro) md:px-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <OrganizationLogo organization={organization} decorative className="size-10" />
          <h1 className="min-w-0 truncate font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
            {organization.name}
          </h1>
        </div>
        {user && (
          <p className="break-words text-muted-foreground">
            {t('home.greeting', { name: user.name })}
          </p>
        )}
      </div>
      {showInvite && (
        <Card>
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-muted-foreground">{t('home.inviteHint')}</p>
            <Button asChild className="w-full sm:w-auto">
              <Link to={`/o/${organization.slug}/settings/invitations`}>
                <UserPlus data-icon="inline-start" />
                {t('home.inviteAction')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
      {renderContent()}
      {/* It stays outside the empty state: the new project removes that state before the dialog is done. */}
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
