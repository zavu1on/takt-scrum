import { sprintSchema, startSprintRequestSchema } from '@takt/contracts';
import type { Sprint, StartSprintRequest } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError, apiFetch } from '@/shared/api/http';
import { issueKeys } from '@/entities/issue';
import { sprintKeys } from '@/entities/sprint';

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/sprints/:sprintId/start`. After the start
 * the backlog, the board and the issue cards of the project and the home of the organization are
 * refetched. After `409` only the backlog is, so the buttons show the new reason.
 */
export function useStartSprintMutation(
  organizationId: string,
  projectKey: string,
  sprintId: string,
) {
  const queryClient = useQueryClient();
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  return useMutation<Sprint, Error, StartSprintRequest>({
    mutationFn: (request) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintId}/start`,
        {
          method: 'POST',
          body: startSprintRequestSchema.parse(request),
          schema: sprintSchema,
        },
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: backlogKey }),
        queryClient.invalidateQueries({ queryKey: issueKeys.board(organizationId, projectKey) }),
        queryClient.invalidateQueries({
          queryKey: [...issueKeys.all(organizationId), 'detail', projectKey],
        }),
        queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) }),
        queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) }),
      ]),
    onError: (error) => {
      if (error instanceof ApiRequestError && error.status === 409) {
        return queryClient.invalidateQueries({ queryKey: backlogKey });
      }
    },
  });
}
