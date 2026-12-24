import { completeSprintRequestSchema, sprintSchema } from '@takt/contracts';
import type { CompleteSprintRequest, Sprint } from '@takt/contracts';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { issueKeys } from '@/entities/issue';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/** Tells that the server rejected the completion because the sprint is no longer active. */
export function isAlreadyCompleted(error: unknown): boolean {
  return error instanceof ApiRequestError && error.apiError.code === 'SPRINT_NOT_ACTIVE';
}

/** Refetches everything that the completion of a sprint of the project changes. */
export function useInvalidateAfterCompletion(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  return async function invalidate() {
    await queryClient.invalidateQueries({ queryKey: sprintKeys.all(organizationId) });
    // Not awaited: the new board has no sprint, so it removes the dialog with its button. The
    // caller must be able to act on the result before that.
    void queryClient.invalidateQueries({ queryKey: issueKeys.board(organizationId, projectKey) });
    void queryClient.invalidateQueries({ queryKey: issueKeys.backlog(organizationId, projectKey) });
    void queryClient.invalidateQueries({
      queryKey: [...issueKeys.all(organizationId), 'detail', projectKey],
    });
    void queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) });
  };
}

const completionKey = (sprintId: string) => ['complete-sprint', sprintId];

/** Tells that a completion of the sprint is running, for those who do not own the mutation. */
export function useIsCompletingSprint(sprintId: string): boolean {
  return useIsMutating({ mutationKey: completionKey(sprintId) }) > 0;
}

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/sprints/:sprintId/complete`. After the
 * completion the sprints, the board, the backlog and the issue cards of the project and my issues are
 * refetched, also when someone else has completed the sprint first.
 */
export function useCompleteSprintMutation(
  organizationId: string,
  projectKey: string,
  sprintId: string,
) {
  const invalidate = useInvalidateAfterCompletion(organizationId, projectKey);
  return useMutation<Sprint, Error, CompleteSprintRequest>({
    mutationKey: completionKey(sprintId),
    mutationFn: (request) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintId}/complete`,
        {
          method: 'POST',
          body: completeSprintRequestSchema.parse(request),
          schema: sprintSchema,
        },
      ),
    onSuccess: invalidate,
    onError: (error) => {
      if (isAlreadyCompleted(error)) return invalidate();
    },
  });
}
