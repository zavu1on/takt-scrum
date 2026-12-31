import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery } from '@/entities/project';
import { SelectProjectDialog } from '@/features/select-project';
import { ApiRequestError } from '@/shared/api/http';
import { useHotkey } from '@/shared/lib/hotkeys';

/** The sections of a project by their `G` key, at the addresses of the project tabs. */
const SECTIONS = { b: 'backlog', d: 'board', s: 'sprints/active', r: 'reports' } as const;

type Section = (typeof SECTIONS)[keyof typeof SECTIONS];

/** What the user wants from a project: one of its sections or a new issue. */
type Target = Section | 'newIssue';

/**
 * The hotkeys of an organization page that lead into a project. The current project is the one of
 * the address, unless its request answered 404.
 */
export function ProjectHotkeys() {
  const navigate = useNavigate();
  const { organization } = useCurrentOrganization();
  const projectKey = useMatch('/o/:orgSlug/p/:projectKey/*')?.params.projectKey;
  const { data: project, error } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey ?? ''),
    enabled: Boolean(organization && projectKey),
  });
  const notFound = error instanceof ApiRequestError && error.status === 404;
  const currentKey = notFound ? undefined : projectKey;

  // The backlog itself handles `N` while no card covers it.
  const onBacklog = useMatch('/o/:orgSlug/p/:projectKey/backlog') !== null;
  const onBacklogCard = useMatch('/o/:orgSlug/p/:projectKey/issues/:issueKey') !== null;
  const { pathname, search } = useLocation();
  // The target of the dialog, which asks for a project when there is no current one. The dialog
  // belongs to the address it was opened at, so «Back» and «Forward» close it.
  const [pending, setPending] = useState<{ target: Target; pathname: string } | null>(null);
  if (pending && pending.pathname !== pathname) setPending(null);

  function openIn(key: string, target: Target) {
    const base = `/o/${organization?.slug}/p/${key}`;
    if (target !== 'newIssue') {
      void navigate(`${base}/${target}`);
      return;
    }
    // Only the card of the backlog shares its filter, the parameters of the board do not.
    void navigate(
      { pathname: `${base}/backlog`, search: onBacklogCard ? search : '' },
      { state: { newIssue: true } },
    );
  }

  function open(target: Target) {
    if (currentKey) openIn(currentKey, target);
    else setPending({ target, pathname });
  }

  // Without a current project the dialog asks for one, and the backlog then checks the permission.
  useHotkey('n', () => open('newIssue'), {
    enabled: currentKey ? !onBacklog && hasProjectPermission(project, 'edit_issues') : true,
  });
  useHotkey(['g', 'b'], () => open(SECTIONS.b));
  useHotkey(['g', 'd'], () => open(SECTIONS.d));
  useHotkey(['g', 's'], () => open(SECTIONS.s));
  useHotkey(['g', 'r'], () => open(SECTIONS.r));

  if (!organization) return null;
  return (
    <SelectProjectDialog
      organizationId={organization.id}
      open={pending !== null}
      onOpenChange={(isOpen) => !isOpen && setPending(null)}
      onSelect={(key) => pending && openIn(key, pending.target)}
    />
  );
}
