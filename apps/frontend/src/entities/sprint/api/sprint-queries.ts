import { sprintDefaultsResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const sprintKeys = {
  all: (orgId: string) => ['sprints', orgId] as const,
  defaults: (orgId: string, projectKey: string) =>
    [...sprintKeys.all(orgId), 'defaults', projectKey] as const,
};

/** Loads the number and the dates that the dialog of a new sprint starts with. */
export const sprintDefaultsQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: sprintKeys.defaults(orgId, projectKey),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/defaults`,
        { schema: sprintDefaultsResponseSchema },
      ),
  });
