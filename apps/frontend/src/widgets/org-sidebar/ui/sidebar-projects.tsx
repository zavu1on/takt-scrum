import type { OrganizationRole } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { Plus, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useMatch } from 'react-router';
import { organizationQuery } from '@/entities/organization';
import {
  canCreateProjects,
  ProjectKeyBadge,
  projectsQuery,
  sidebarProjects,
} from '@/entities/project';
import { CreateProjectDialog } from '@/features/create-project';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

const ITEM_CLASS =
  'flex h-9 items-center gap-2 rounded-md px-2.5 text-sm font-medium outline-none transition-colors duration-(--duration-micro) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50';

interface SidebarProjectsProps {
  organization: { id: string; slug: string; role: OrganizationRole };
  /** Called when a project is chosen, so the narrow-screen sheet can close. */
  onNavigate: () => void;
}

/** The «Проекты» section of the sidebar: the link to the list, the first projects and the create button. */
export function SidebarProjects({ organization, onNavigate }: SidebarProjectsProps) {
  const { t, i18n } = useTranslation('projects');
  const [isDialogOpen, setDialogOpen] = useState(false);
  const currentKey = useMatch('/o/:orgSlug/p/:projectKey/*')?.params.projectKey;
  const { data: projects, isPending } = useQuery(projectsQuery(organization.id));
  const { data: details } = useQuery(organizationQuery(organization.id));
  const items = useMemo(
    () => sidebarProjects(projects ?? [], new Intl.Collator(i18n.language)),
    [projects, i18n.language],
  );
  // While the flag is unknown the button stays hidden.
  const canCreate = details
    ? canCreateProjects(organization.role, details.membersCanCreateProjects)
    : false;

  return (
    <section aria-labelledby="sidebar-projects-heading" className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Link
          id="sidebar-projects-heading"
          to={`/o/${organization.slug}/projects`}
          onClick={onNavigate}
          className="rounded-md px-2.5 py-1 text-xs font-medium tracking-wide text-muted-foreground uppercase outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t('title')}
        </Link>
        {canCreate && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('newProject')}
            onClick={() => setDialogOpen(true)}
          >
            <Plus />
          </Button>
        )}
      </div>
      {isPending ? (
        <div aria-busy="true" className="flex flex-col gap-1">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-9 w-full" />
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((project) => {
            const isCurrent = project.key === currentKey;
            return (
              <li key={project.id}>
                <Link
                  to={`/o/${organization.slug}/p/${project.key}/backlog`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={onNavigate}
                  className={cn(
                    ITEM_CLASS,
                    isCurrent ? 'bg-muted text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <ProjectKeyBadge projectKey={project.key} className="min-w-10 justify-center" />
                  <span className="min-w-0 flex-1 truncate">{project.name}</span>
                  {project.isFavorite && (
                    <Star aria-hidden className="size-3.5 shrink-0 fill-current" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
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
