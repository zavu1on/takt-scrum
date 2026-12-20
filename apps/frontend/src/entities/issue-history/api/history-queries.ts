import { issueHistoryResponseSchema, type IssueHistoryResponse } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const issueHistoryKeys = {
  all: (orgId: string) => ['issue-history', orgId] as const,
  list: (orgId: string, projectKey: string, issueKey: string) =>
    [...issueHistoryKeys.all(orgId), 'list', projectKey, issueKey] as const,
};

/** Loads the history of an issue, the oldest entry first. `issueKey` is a key like `TKT-12`. */
export const issueHistoryQuery = (orgId: string, projectKey: string, issueKey: string) =>
  queryOptions({
    queryKey: issueHistoryKeys.list(orgId, projectKey, issueKey),
    queryFn: (): Promise<IssueHistoryResponse> =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}/history`,
        { schema: issueHistoryResponseSchema },
      ),
  });
