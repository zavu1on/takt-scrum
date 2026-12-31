import { useMatch } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { SelectProjectDialog } from '@/features/select-project';
import { useHotkey } from '@/shared/lib/hotkeys';
import type { ProjectNavigation } from '../model/use-project-navigation';

/** The hotkeys of an organization page that lead into a project, and the choice of a project. */
export function ProjectHotkeys({ navigation }: { navigation: ProjectNavigation }) {
  const { organization } = useCurrentOrganization();
  const { currentKey, canCreateIssue, open, selectProject } = navigation;
  // The backlog itself handles `N` while no card covers it.
  const onBacklog = useMatch('/o/:orgSlug/p/:projectKey/backlog') !== null;

  useHotkey('n', () => open('newIssue'), {
    enabled: canCreateIssue && !(currentKey && onBacklog),
  });
  useHotkey(['g', 'b'], () => open('backlog'));
  useHotkey(['g', 'd'], () => open('board'));
  useHotkey(['g', 's'], () => open('sprints/active'));
  useHotkey(['g', 'r'], () => open('reports'));

  if (!organization) return null;
  return <SelectProjectDialog organizationId={organization.id} {...selectProject} />;
}
