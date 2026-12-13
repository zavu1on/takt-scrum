import {
  projectMemberResponseSchema,
  type ProjectMemberResponse,
  type UpdateProjectMemberRequest,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { projectKeys } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { apiFetch, ApiRequestError } from '@/shared/api/http';

interface ChangeVariables {
  membershipId: string;
  userId: string;
  changes: UpdateProjectMemberRequest;
}

/**
 * Sends `PATCH /api/organizations/:orgId/projects/:key/members/:membershipId`.
 * The table shows the change at once and goes back to the old value when the server refuses.
 * The project is read again when the change touches the current user or the server answers `403`,
 * because the permissions of the user may have changed.
 */
export function useChangeProjectMember(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const membersKey = projectKeys.members(organizationId, projectKey);
  const detailKey = projectKeys.detail(organizationId, projectKey);

  return useMutation<
    ProjectMemberResponse,
    Error,
    ChangeVariables,
    { previous?: ProjectMemberResponse[] }
  >({
    mutationFn: ({ membershipId, changes }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/members/${membershipId}`,
        { method: 'PATCH', body: changes, schema: projectMemberResponseSchema },
      ),
    onMutate: async ({ membershipId, changes }) => {
      await queryClient.cancelQueries({ queryKey: membersKey });
      const previous = queryClient.getQueryData<ProjectMemberResponse[]>(membersKey);
      queryClient.setQueryData<ProjectMemberResponse[]>(membersKey, (members) =>
        members?.map((member) =>
          member.membershipId === membershipId ? { ...member, ...changes } : member,
        ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(membersKey, context?.previous);
    },
    onSettled: (_data, error, { userId }) => {
      const isForbidden = error instanceof ApiRequestError && error.status === 403;
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: membersKey }),
        userId === user?.id || isForbidden
          ? queryClient.invalidateQueries({ queryKey: detailKey })
          : undefined,
      ]);
    },
  });
}
