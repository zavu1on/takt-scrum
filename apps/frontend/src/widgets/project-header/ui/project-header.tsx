import type { ProjectResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useMatch } from 'react-router';
import { ProjectKeyBadge } from '@/entities/project';
import { FavoriteToggle } from '@/features/toggle-project-favorite';
import { cn } from '@/shared/lib/utils';
import { Skeleton } from '@/shared/ui/skeleton';

const TABS = ['backlog', 'board', 'sprint', 'reports', 'settings'] as const;

const tabClassName = (isActive: boolean) =>
  cn(
    'border-b-2 px-1 pb-2 text-sm font-medium outline-none transition-colors duration-(--duration-micro) focus-visible:ring-3 focus-visible:ring-ring/50',
    isActive
      ? 'border-foreground text-foreground'
      : 'border-transparent text-muted-foreground hover:text-foreground',
  );

interface ProjectHeaderProps {
  organization: { id: string; slug: string };
  project: ProjectResponse;
}

/** The header of a project page: key, name, star and the tabs of the project. */
export function ProjectHeader({ organization, project }: ProjectHeaderProps) {
  const { t } = useTranslation('projects');
  const base = `/o/${organization.slug}/p/${project.key}`;
  // Two tabs are current on addresses other than their own link: «Спринт» leads to
  // `sprints/active` but stands for the page of any sprint and its retro, and the sprint history
  // at `sprints` belongs to «Отчёты».
  const onSprintPage = useMatch('/o/:orgSlug/p/:projectKey/sprints/:segment/*') !== null;
  const onReports = useMatch('/o/:orgSlug/p/:projectKey/reports/*') !== null;
  const onHistory = useMatch('/o/:orgSlug/p/:projectKey/sprints') !== null;
  const computed = {
    sprint: { to: `${base}/sprints/active`, isActive: onSprintPage },
    reports: { to: `${base}/reports`, isActive: onReports || onHistory },
  };
  return (
    <header className="flex flex-col gap-3 border-b px-4 pt-6 md:px-6">
      <div className="flex items-center justify-between gap-3">
        <h1
          aria-label={`${project.key} · ${project.name}`}
          className="flex min-w-0 items-center gap-3 font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10"
        >
          <ProjectKeyBadge projectKey={project.key} className="text-sm" />
          <span className="min-w-0 truncate">{project.name}</span>
        </h1>
        <FavoriteToggle organizationId={organization.id} project={project} />
      </div>
      <nav aria-label={t('project.tabsLabel')} className="-mb-px flex gap-2 sm:gap-4">
        {TABS.map((tab) =>
          tab === 'sprint' || tab === 'reports' ? (
            // Not a `NavLink`: it would compare only the address of the link.
            <Link
              key={tab}
              to={computed[tab].to}
              aria-current={computed[tab].isActive ? 'page' : undefined}
              className={tabClassName(computed[tab].isActive)}
            >
              {t(`project.tabs.${tab}`)}
            </Link>
          ) : (
            <NavLink
              key={tab}
              to={`${base}/${tab}`}
              className={({ isActive }) => tabClassName(isActive)}
            >
              {t(`project.tabs.${tab}`)}
            </NavLink>
          ),
        )}
      </nav>
    </header>
  );
}

/** Stands in for the header while the project loads. */
export function ProjectHeaderSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 border-b px-4 pt-6 pb-3 md:px-6">
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <Skeleton className="h-5 w-24" />
    </div>
  );
}
