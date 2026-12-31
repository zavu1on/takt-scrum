import { useQuery } from '@tanstack/react-query';
import {
  ChartColumn,
  FolderKanban,
  Home,
  Kanban,
  ListTodo,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  Timer,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { OrganizationLogo, useOrganizations } from '@/entities/organization';
import { ProjectKeyBadge, projectsQuery } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { useChangeAppearance } from '@/features/change-appearance';
import type { PaletteCommand } from './commands';

/** The pages of a project, at the addresses of the project tabs. */
const PROJECT_PAGES = [
  { name: 'backlog', path: 'backlog', Icon: ListTodo },
  { name: 'board', path: 'board', Icon: Kanban },
  { name: 'sprint', path: 'sprints/active', Icon: Timer },
  { name: 'reports', path: 'reports', Icon: ChartColumn },
  { name: 'projectSettings', path: 'settings', Icon: Settings },
] as const;

/** The pages of an organization, at the addresses of the sidebar. */
const SECTIONS = [
  { name: 'home', path: '', Icon: Home },
  { name: 'projects', path: '/projects', Icon: FolderKanban },
  { name: 'organizationSettings', path: '/settings', Icon: Settings },
] as const;

/** The themes, as in the user menu. */
const THEMES = [
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
  { value: 'system', Icon: Monitor },
] as const;

/**
 * All commands of the palette in the order of the list.
 * @param projectKey The current project, without it there is no group of its pages.
 * @param onNewIssue Creates an issue. Without it there is no command «Новая задача».
 * @returns The commands and the state of the projects, which load on their own.
 */
export function usePaletteCommands(
  organization: { id: string; slug: string },
  projectKey: string | undefined,
  onNewIssue: (() => void) | undefined,
) {
  const { t } = useTranslation('palette');
  const navigate = useNavigate();
  const base = `/o/${organization.slug}`;
  const go = (path: string) => () => void navigate(path);

  const actions: PaletteCommand[] = onNewIssue
    ? [
        {
          id: 'newIssue',
          group: 'actions',
          label: t('commands.newIssue'),
          keywords: [],
          icon: <Plus aria-hidden />,
          run: onNewIssue,
          // The dialog «Выберите проект» remembers this element, not one of the closed palette.
          returnsFocus: true,
          opensOverPage: true,
        },
      ]
    : [];
  const currentProject: PaletteCommand[] = projectKey
    ? PROJECT_PAGES.map(({ name, path, Icon }) => ({
        id: name,
        group: 'currentProject',
        label: t(`commands.${name}`),
        keywords: [],
        icon: <Icon aria-hidden />,
        run: go(`${base}/p/${projectKey}/${path}`),
      }))
    : [];
  const sections: PaletteCommand[] = SECTIONS.map(({ name, path, Icon }) => ({
    id: name,
    group: 'sections',
    label: t(`commands.${name}`),
    keywords: [],
    icon: <Icon aria-hidden />,
    run: go(`${base}${path}`),
  }));
  const { data, isPending, isError } = useQuery(projectsQuery(organization.id));
  // The order of the server is kept, so the recently opened projects stay first.
  const projects: PaletteCommand[] = (data ?? [])
    .filter((project) => project.archivedAt === null)
    .map((project) => ({
      id: project.id,
      group: 'projects',
      label: project.name,
      keywords: [project.key],
      icon: <ProjectKeyBadge projectKey={project.key} />,
      run: go(`${base}/p/${project.key}/backlog`),
    }));
  const { data: memberships } = useOrganizations();
  const organizations: PaletteCommand[] = (memberships ?? [])
    .filter((other) => other.id !== organization.id)
    .map((other) => ({
      id: other.id,
      group: 'organizations',
      label: other.name,
      keywords: [],
      icon: <OrganizationLogo organization={other} decorative className="size-5 text-[9px]" />,
      run: go(`/o/${other.slug}`),
    }));
  const { data: user } = useCurrentUser();
  const { mutate: changeAppearance } = useChangeAppearance();
  const themes: PaletteCommand[] = THEMES.map(({ value, Icon }) => ({
    id: `theme-${value}`,
    group: 'theme',
    label: t(`theme.${value}`, { ns: 'common' }),
    keywords: [],
    icon: <Icon aria-hidden />,
    checked: user?.theme === value,
    run: () => changeAppearance({ theme: value }),
    returnsFocus: true,
  }));

  return {
    commands: [
      ...actions,
      ...currentProject,
      ...sections,
      ...projects,
      ...organizations,
      ...themes,
    ],
    projectsPending: isPending,
    projectsFailed: isError && !data,
  };
}
