import { sprintPulseResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const pulseKeys = {
  all: (orgId: string) => ['pulse', orgId] as const,
  sprint: (orgId: string, projectKey: string, sprintId: string) =>
    [...pulseKeys.all(orgId), 'sprint', projectKey, sprintId] as const,
};

/**
 * Loads the Pulse of an active sprint. It is never fresh: the day changes, and others change the
 * issues and send their check-ins.
 */
export const sprintPulseQuery = (orgId: string, projectKey: string, sprintId: string) =>
  queryOptions({
    queryKey: pulseKeys.sprint(orgId, projectKey, sprintId),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintId}/pulse`,
        { schema: sprintPulseResponseSchema },
      ),
    staleTime: 0,
  });
