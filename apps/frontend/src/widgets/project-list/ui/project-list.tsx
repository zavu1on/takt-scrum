import type { ProjectSummary } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { FolderKanban } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ProjectKeyBadge, projectsQuery, projectTabs, type ProjectTabs } from '@/entities/project';
import { FavoriteToggle } from '@/features/toggle-project-favorite';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';

export type ProjectListTab = keyof ProjectTabs;

const TAB_KEYS: readonly ProjectListTab[] = ['recent', 'favorites', 'archived'];

interface ProjectListProps {
  organization: { id: string; slug: string };
  tab: ProjectListTab;
  onTabChange: (tab: ProjectListTab) => void;
  /** The create button for the empty state of an organization without projects. `null` hides it. */
  createAction: ReactNode;
}

function ProjectRow({
  project,
  organization,
}: {
  project: ProjectSummary;
  organization: { id: string; slug: string };
}) {
  return (
    <li className="relative">
      <Link
        to={`/o/${organization.slug}/p/${project.key}/backlog`}
        className="flex min-h-14 flex-col gap-1 rounded-lg px-3 py-2 pr-14 outline-none transition-colors duration-(--duration-micro) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:flex-row md:items-center md:gap-3"
      >
        <span className="flex min-w-0 items-center gap-3 md:w-64 md:shrink-0">
          <ProjectKeyBadge projectKey={project.key} className="min-w-10 justify-center" />
          <span className="min-w-0 truncate font-medium">{project.name}</span>
        </span>
        {project.description && (
          <span className="min-w-0 text-sm text-muted-foreground md:flex-1 md:truncate">
            {project.description}
          </span>
        )}
      </Link>
      <FavoriteToggle
        organizationId={organization.id}
        project={project}
        className="absolute top-1/2 right-2 -translate-y-1/2"
      />
    </li>
  );
}

function ProjectsSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-14 w-full" />
      ))}
    </div>
  );
}

function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
      <FolderKanban aria-hidden className="size-8 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      {children}
    </div>
  );
}

/** The three tabs of the projects screen with the rows, the loading skeleton, the error and the empty states. */
export function ProjectList({ organization, tab, onTabChange, createAction }: ProjectListProps) {
  const { t, i18n } = useTranslation('projects');
  const { data, isPending, isError, refetch, isRefetching } = useQuery(
    projectsQuery(organization.id),
  );
  const tabs = useMemo(
    () => (data ? projectTabs(data, new Intl.Collator(i18n.language)) : undefined),
    [data, i18n.language],
  );

  function renderContent(key: ProjectListTab) {
    if (isError) {
      return (
        <Alert variant="destructive">
          <AlertTitle>{t('list.error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={isRefetching}
              onClick={() => void refetch()}
            >
              {t('list.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    if (!tabs || !data) return <ProjectsSkeleton />;
    const rows = tabs[key];
    if (rows.length === 0) {
      if (key === 'favorites') return <EmptyState title={t('list.empty.favorites.title')} />;
      if (key === 'archived') return <EmptyState title={t('list.empty.archived.title')} />;
      return (
        <EmptyState
          title={t('list.empty.none.title')}
          description={t('list.empty.none.description')}
        >
          {data.length === 0 ? createAction : null}
        </EmptyState>
      );
    }
    return (
      <ul className="flex flex-col gap-1">
        {rows.map((project) => (
          <ProjectRow key={project.id} project={project} organization={organization} />
        ))}
      </ul>
    );
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTabChange(value as ProjectListTab)}
      className="gap-4"
    >
      <TabsList variant="line" aria-label={t('list.tabsLabel')}>
        {TAB_KEYS.map((key) => (
          <TabsTrigger key={key} value={key}>
            {t(`list.tabs.${key}`)}
          </TabsTrigger>
        ))}
      </TabsList>
      {TAB_KEYS.map((key) => (
        <TabsContent key={key} value={key} aria-busy={isPending}>
          {renderContent(key)}
        </TabsContent>
      ))}
    </Tabs>
  );
}
