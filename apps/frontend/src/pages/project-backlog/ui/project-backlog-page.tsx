import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { BacklogFilterPanel } from '@/features/filter-backlog';
import { IssueDragProvider } from '@/features/rank-issue';
import { hasProjectPermission, projectQuery } from '@/entities/project';
import { ActiveSprintSection } from '@/widgets/active-sprint-section';
import { PlannedSprintSections } from '@/widgets/planned-sprint-sections';
import { BacklogSection } from '@/widgets/backlog-section';
import { IssuePanel } from '@/widgets/issue-panel';

/**
 * `/o/:orgSlug/p/:projectKey/backlog`: the backlog section of the project. At
 * `.../issues/:issueKey` the card of the issue opens over it.
 */
export function ProjectBacklogPage() {
  const { projectKey = '', issueKey } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { focusIssueKey?: string; focusList?: boolean } | null;
  const focusIssueKey = state?.focusIssueKey;
  // The address parameters hold the backlog filter, so every move between the list and a card keeps them.
  const { search } = location;
  const toIssue = (key: string) => `../issues/${encodeURIComponent(key)}`;
  const { organization } = useCurrentOrganization();
  const { data: project } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  if (!organization) return null;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6">
      <IssueDragProvider organizationId={organization.id} projectKey={projectKey}>
        <BacklogFilterPanel organizationId={organization.id} projectKey={projectKey} />
        <ActiveSprintSection
          organizationId={organization.id}
          projectKey={projectKey}
          canRank={hasProjectPermission(project, 'rank_backlog')}
          openIssueKey={issueKey}
          onOpenIssue={(key) => void navigate({ pathname: toIssue(key), search })}
        />
        <PlannedSprintSections
          organizationId={organization.id}
          projectKey={projectKey}
          canManageSprints={hasProjectPermission(project, 'manage_sprints')}
          canRank={hasProjectPermission(project, 'rank_backlog')}
          openIssueKey={issueKey}
          onOpenIssue={(key) => void navigate({ pathname: toIssue(key), search })}
        />
        <BacklogSection
          organizationId={organization.id}
          projectKey={projectKey}
          canCreate={hasProjectPermission(project, 'edit_issues')}
          canRank={hasProjectPermission(project, 'rank_backlog')}
          openIssueKey={issueKey}
          onOpenIssue={(key) => void navigate({ pathname: toIssue(key), search })}
          focusIssueKey={focusIssueKey}
          focusList={state?.focusList}
        />
      </IssueDragProvider>
      {issueKey && (
        <IssuePanel
          organizationId={organization.id}
          projectKey={projectKey}
          issueKey={issueKey}
          canEdit={hasProjectPermission(project, 'edit_issues')}
          canComment={hasProjectPermission(project, 'comment')}
          onKeyResolved={(key) =>
            void navigate({ pathname: toIssue(key), search }, { replace: true })
          }
          onDeleted={() =>
            void navigate({ pathname: '../backlog', search }, { state: { focusList: true } })
          }
          onClose={() =>
            void navigate(
              { pathname: '../backlog', search },
              { state: { focusIssueKey: issueKey } },
            )
          }
        />
      )}
    </div>
  );
}
