import {
  projectMemberResponseSchema,
  type AddProjectMemberRequest,
  type ProjectMemberResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { projectKeys } from '@/entities/project';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations/:orgId/projects/:key/members` and refreshes the list of project members. */
export function useAddProjectMember(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  return useMutation<ProjectMemberResponse, Error, AddProjectMemberRequest>({
    mutationFn: (body) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/members`,
        { method: 'POST', body, schema: projectMemberResponseSchema },
      ),
    // A rejected request may mean the list is stale, so it is read again in both cases.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: projectKeys.members(organizationId, projectKey) }),
  });
}
