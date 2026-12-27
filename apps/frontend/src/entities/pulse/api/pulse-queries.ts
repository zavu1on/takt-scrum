import { sprintPulseResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

export const pulseKeys = {
  all: (orgId: string) => ['pulse', orgId] as const,
  sprint: (orgId: string, projectKey: string, sprintId: string) =>
    [...pulseKeys.all(orgId), 'sprint', projectKey, sprintId] as const,
};

const POLL_MS = 20_000;

/** A completed sprint has no live Pulse any more, unlike other errors, which can pass. */
const isSprintNotActive = (error: Error | null) =>
  error instanceof ApiRequestError && error.apiError.code === 'SPRINT_NOT_ACTIVE';

/**
 * Loads the Pulse of an active sprint. It is never fresh: the day changes, and others change the
 * issues and send their check-ins. So an open page asks again every 20 seconds, but a hidden tab
 * does not.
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
    refetchInterval: ({ state }) => (isSprintNotActive(state.error) ? false : POLL_MS),
  });
