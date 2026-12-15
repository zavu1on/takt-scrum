import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery } from '@/entities/project';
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
  const { organization } = useCurrentOrganization();
  const { data: project } = useQuery({
    ...projectQuery(organization?.id ?? '', projectKey),
    enabled: Boolean(organization),
  });
  if (!organization) return null;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 md:px-6">
      <BacklogSection
        organizationId={organization.id}
        projectKey={projectKey}
        canCreate={hasProjectPermission(project, 'edit_issues')}
        canRank={hasProjectPermission(project, 'rank_backlog')}
        openIssueKey={issueKey}
        onOpenIssue={(key) => void navigate(`../issues/${encodeURIComponent(key)}`)}
        focusIssueKey={focusIssueKey}
        focusList={state?.focusList}
      />
      {issueKey && (
        <IssuePanel
          organizationId={organization.id}
          projectKey={projectKey}
          issueKey={issueKey}
          canEdit={hasProjectPermission(project, 'edit_issues')}
          canComment={hasProjectPermission(project, 'comment')}
          onKeyResolved={(key) =>
            void navigate(`../issues/${encodeURIComponent(key)}`, { replace: true })
          }
          onDeleted={() => void navigate('../backlog', { state: { focusList: true } })}
          onClose={() => void navigate('../backlog', { state: { focusIssueKey: issueKey } })}
        />
      )}
    </div>
  );
}
