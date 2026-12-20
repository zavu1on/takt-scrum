import {
  projectResponseSchema,
  type CreateProjectRequest,
  type ProjectResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { projectKeys } from '@/entities/project';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations/:orgId/projects`. The projects and key checks are refreshed before the mutation resolves. */
export function useCreateProject(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<ProjectResponse, Error, CreateProjectRequest>({
    mutationFn: (request) =>
      apiFetch(`/organizations/${organizationId}/projects`, {
        method: 'POST',
        body: request,
        schema: projectResponseSchema,
      }),
    // The list and the cached key checks are stale: the new key is taken now.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKeys.all(organizationId) }),
  });
}
