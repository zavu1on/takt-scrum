import { backlogResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const issueKeys = {
  all: (orgId: string) => ['issues', orgId] as const,
  backlog: (orgId: string, key: string) => [...issueKeys.all(orgId), 'backlog', key] as const,
};

/** Loads the backlog of a project: a list of sections. */
export const backlogQuery = (orgId: string, key: string) =>
  queryOptions({
    queryKey: issueKeys.backlog(orgId, key),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(key)}/backlog`, {
        schema: backlogResponseSchema,
      }),
  });
