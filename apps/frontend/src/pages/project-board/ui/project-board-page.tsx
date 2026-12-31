import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';
import { boardQuery, issueKeys } from '@/entities/issue';
import { organizationQuery, useCurrentOrganization } from '@/entities/organization';
import { hasProjectPermission, projectQuery, useProjectUpdates } from '@/entities/project';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { IssuePanel } from '@/widgets/issue-panel';
import { SprintBoard } from '@/widgets/sprint-board';
import { useRefreshOnNewDay } from '../lib/use-refresh-on-new-day';

function BoardSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-7 w-48" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-48" />
        ))}
      </div>
    </div>
  );
}

/**
 * `/o/:orgSlug/p/:projectKey/board`: the board of the active sprint. At `.../board/issues/:issueKey`
 * the card of the issue opens over it.
 */
export function ProjectBoardPage() {
  const { t } = useTranslation('board');
  const { projectKey = '', issueKey } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { focusIssueKey?: string } | null;
  // The address parameters hold the board filter, so every move between the board and a card keeps them.
  const { search } = location;
  const toIssue = (key: string) => ({
    pathname: `../board/issues/${encodeURIComponent(key)}`,
    search,
  });
  const toBoard = { pathname: '../board', search };
  const { organization } = useCurrentOrganization();
  const organizationId = organization?.id ?? '';
  const enabled = Boolean(organization);
  const { data: project } = useQuery({ ...projectQuery(organizationId, projectKey), enabled });
  const detail = useQuery({ ...organizationQuery(organizationId), enabled });
  const board = useQuery({ ...boardQuery(organizationId, projectKey), enabled });
  // The aging marks and the days left of the header change with the day of the organization.
  useRefreshOnNewDay({
    timeZone: detail.data?.timezone,
    readAt: board.dataUpdatedAt,
    // A read that is still running is not started again.
    refresh: () => void board.refetch({ cancelRefetch: false }),
  });
  const queryClient = useQueryClient();
  useProjectUpdates({
    organizationId,
    projectKey,
    kind: 'board',
    enabled: Boolean(board.data),
    queryKey: issueKeys.board(organizationId, projectKey),
    onChange: () =>
      void queryClient.invalidateQueries({
        queryKey: issueKeys.board(organizationId, projectKey),
      }),
  });
  if (!organization) return null;
  // The board needs both: its cards, and the time zone of the organization for the header.
  const failed = [detail, board].filter((query) => query.error && !query.data);
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 md:px-6">
      {failed.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => failed.forEach((query) => void query.refetch())}
            >
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : board.data && detail.data ? (
        <SprintBoard
          organizationId={organizationId}
          projectKey={projectKey}
          board={board.data}
          timeZone={detail.data.timezone}
          canMove={hasProjectPermission(project, 'move_issues')}
          canManageSprints={hasProjectPermission(project, 'manage_sprints')}
          onOpenIssue={(key) => void navigate(toIssue(key))}
          focusIssueKey={state?.focusIssueKey}
        />
      ) : (
        <BoardSkeleton />
      )}
      {issueKey && (
        <IssuePanel
          organizationId={organizationId}
          projectKey={projectKey}
          issueKey={issueKey}
          canEdit={hasProjectPermission(project, 'edit_issues')}
          canComment={hasProjectPermission(project, 'comment')}
          onKeyResolved={(key) => void navigate(toIssue(key), { replace: true })}
          onDeleted={() => void navigate(toBoard)}
          onClose={() => void navigate(toBoard, { state: { focusIssueKey: issueKey } })}
        />
      )}
    </div>
  );
}
