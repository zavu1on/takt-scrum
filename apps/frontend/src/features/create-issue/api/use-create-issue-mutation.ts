import {
  issueSummarySchema,
  type BacklogIssue,
  type BacklogResponse,
  type CreateIssueRequest,
  type IssueSummary,
} from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { issueKeys } from '@/entities/issue';
import { projectKeys } from '@/entities/project';
import { toast } from 'sonner';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/** A new issue has no assignee, epic, labels, description or criteria, so it is not ready. */
function toBacklogIssue(issue: IssueSummary): BacklogIssue {
  return { ...issue, assigneeId: null, epicId: null, labelIds: [], ready: false };
}

/** Adds the issue to the end of the backlog section, unless the cache already has it. */
function withIssue(backlog: BacklogResponse | undefined, issue: IssueSummary) {
  if (!backlog) return backlog;
  return {
    ...backlog,
    sections: backlog.sections.map((section) =>
      section.kind === 'backlog' && !section.issues.some(({ id }) => id === issue.id)
        ? { ...section, issues: [...section.issues, toBacklogIssue(issue)] }
        : section,
    ),
  };
}

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/issues`. The created issue is appended to
 * the cached backlog at once, and the backlog is refetched so the order matches the server.
 */
export function useCreateIssueMutation(organizationId: string, projectKey: string) {
  const { t } = useTranslation('backlog');
  const queryClient = useQueryClient();
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  return useMutation<IssueSummary, Error, CreateIssueRequest>({
    mutationFn: (request) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues`,
        {
          method: 'POST',
          body: request,
          schema: issueSummarySchema,
        },
      ),
    onSuccess: (issue) => {
      queryClient.setQueryData<BacklogResponse>(backlogKey, (backlog) => withIssue(backlog, issue));
      return queryClient.invalidateQueries({ queryKey: backlogKey });
    },
    onError: (error) => {
      toast.error(t('quick.failed'));
      // The role could have changed, so the cached permissions of the project are stale.
      if (error instanceof ApiRequestError && error.apiError.code === 'FORBIDDEN_PROJECT_ROLE') {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
    },
  });
}
