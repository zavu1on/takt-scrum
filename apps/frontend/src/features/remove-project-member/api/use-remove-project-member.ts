import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { issueKeys } from '@/entities/issue';
import { projectKeys } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { apiFetch, ApiRequestError } from '@/shared/api/http';

/**
 * Sends `DELETE /api/organizations/:orgId/projects/:key/members/:membershipId` and reads the list again.
 * The project is read again when the user removes themselves or the server answers `403`,
 * because the permissions of the user may have changed. My issues are read again when the user removes
 * themselves, because they lose the issues of the project.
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
        // The server releases the issues assigned to a removed member.
        userId === user?.id
          ? queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) })
          : undefined,
      ]);
    },
  });
}
