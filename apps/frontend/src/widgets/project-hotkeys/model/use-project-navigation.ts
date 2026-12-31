import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery } from '@/entities/project';
import { ApiRequestError } from '@/shared/api/http';

/** The sections of a project, at the addresses of the project tabs. */
export type ProjectSection = 'backlog' | 'board' | 'sprints/active' | 'reports';

/** What the user wants from a project: one of its sections or a new issue. */
export type ProjectTarget = ProjectSection | 'newIssue';

/**
 * The way into a project from an organization page, shared by the hotkeys and the command palette.
 * The current project is the one of the address, unless its request answered 404.
 * @returns `currentKey`, whether a new issue can be created, `open`, and the state of the dialog
 * «Выберите проект», which `open` shows when there is no current project.
 */
export function useProjectNavigation() {
  const navigate = useNavigate();
  const { organization } = useCurrentOrganization();
  const projectKey = useMatch('/o/:orgSlug/p/:projectKey/*')?.params.projectKey;
  const { data: project, error } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey ?? ''),
    enabled: Boolean(organization && projectKey),
  });
  const notFound = error instanceof ApiRequestError && error.status === 404;
  const currentKey = notFound ? undefined : projectKey;

  const onBacklog = useMatch('/o/:orgSlug/p/:projectKey/backlog') !== null;
  const onBacklogCard = useMatch('/o/:orgSlug/p/:projectKey/issues/:issueKey') !== null;
  const { pathname, search } = useLocation();
  // The dialog belongs to the address it was opened at, so «Back» and «Forward» close it.
  const [pending, setPending] = useState<{ target: ProjectTarget; pathname: string } | null>(null);
  if (pending && pending.pathname !== pathname) setPending(null);

  function openIn(key: string, target: ProjectTarget) {
    const base = `/o/${organization?.slug}/p/${key}`;
    if (target !== 'newIssue') {
      void navigate(`${base}/${target}`);
      return;
    }
    // Only the backlog and its cards share the filter, the parameters of the board do not.
    const keepsFilter = key === currentKey && (onBacklog || onBacklogCard);
    void navigate(
      { pathname: `${base}/backlog`, search: keepsFilter ? search : '' },
      { state: { newIssue: true } },
    );
  }

  return {
    currentKey,
    // Without a current project the dialog asks for one, and the backlog then checks the permission.
    canCreateIssue: currentKey ? hasProjectPermission(project, 'edit_issues') : true,
    open(target: ProjectTarget) {
      if (currentKey) openIn(currentKey, target);
      else setPending({ target, pathname });
    },
    selectProject: {
      open: pending !== null,
      onOpenChange: (isOpen: boolean) => !isOpen && setPending(null),
      onSelect: (key: string) => pending && openIn(key, pending.target),
    },
  };
}

export type ProjectNavigation = ReturnType<typeof useProjectNavigation>;
