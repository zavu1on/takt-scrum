import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { projectKeys } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { apiFetch, ApiRequestError } from '@/shared/api/http';

/**
 * Sends `DELETE /api/organizations/:orgId/projects/:key/members/:membershipId` and reads the list again.
 * The project is read again when the user removes themselves or the server answers `403`,
 * because the permissions of the user may have changed.
 */
export function useRemoveProjectMember(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  return useMutation<void, Error, { membershipId: string; userId: string }>({
    mutationFn: ({ membershipId }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/members/${membershipId}`,
        { method: 'DELETE', schema: z.void() },
      ),
    onSettled: (_data, error, { userId }) => {
      const isForbidden = error instanceof ApiRequestError && error.status === 403;
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: projectKeys.members(organizationId, projectKey),
        }),
        userId === user?.id || isForbidden
          ? queryClient.invalidateQueries({
              queryKey: projectKeys.detail(organizationId, projectKey),
            })
          : undefined,
      ]);
    },
  });
}
