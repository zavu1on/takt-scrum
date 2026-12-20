import type { ProjectResponse, ProjectSummary } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { projectKeys } from '@/entities/project';
import { apiFetch } from '@/shared/api/http';

interface ToggleVariables {
  projectKey: string;
  isFavorite: boolean;
}

/**
 * Sets or removes the favorite mark of a project. The list and the project page change at once and
 * go back to the previous values when the server refuses.
 */
export function useToggleProjectFavorite(organizationId: string) {
  const queryClient = useQueryClient();
  const listKey = projectKeys.list(organizationId);

  return useMutation<
    void,
    Error,
    ToggleVariables,
    { list?: ProjectSummary[]; detail?: ProjectResponse }
  >({
    mutationFn: ({ projectKey, isFavorite }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/favorite`,
        { method: isFavorite ? 'PUT' : 'DELETE', schema: z.void() },
      ),
    onMutate: async ({ projectKey, isFavorite }) => {
      const detailKey = projectKeys.detail(organizationId, projectKey);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: detailKey }),
      ]);
      const previous = {
        list: queryClient.getQueryData<ProjectSummary[]>(listKey),
        detail: queryClient.getQueryData<ProjectResponse>(detailKey),
      };
      queryClient.setQueryData<ProjectSummary[]>(listKey, (list) =>
        list?.map((project) => (project.key === projectKey ? { ...project, isFavorite } : project)),
      );
      queryClient.setQueryData<ProjectResponse>(detailKey, (project) =>
        project ? { ...project, isFavorite } : project,
      );
      return previous;
    },
    onError: (_error, { projectKey }, previous) => {
      queryClient.setQueryData(listKey, previous?.list);
      queryClient.setQueryData(projectKeys.detail(organizationId, projectKey), previous?.detail);
    },
    onSettled: (_data, _error, { projectKey }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey }),
        queryClient.invalidateQueries({ queryKey: projectKeys.detail(organizationId, projectKey) }),
      ]),
  });
}
