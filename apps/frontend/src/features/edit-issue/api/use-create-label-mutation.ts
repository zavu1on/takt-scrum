import { labelSchema, type Label } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { labelKeys, projectLabelsQuery } from '@/entities/label';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/**
 * Sends `POST /api/organizations/:orgId/projects/:key/labels` and adds the created label to the
 * cached labels of the project. When the name is taken, the labels are loaded again and the
 * existing label is returned instead, because the user wanted a label with that name.
 */
export function useCreateLabelMutation(organizationId: string, projectKey: string) {
  const queryClient = useQueryClient();
  return useMutation<Label, Error, string>({
    mutationFn: async (name) => {
      try {
        return await apiFetch(
          `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/labels`,
          { method: 'POST', body: { name }, schema: labelSchema },
        );
      } catch (error) {
        if (!(error instanceof ApiRequestError) || error.apiError.code !== 'LABEL_NAME_TAKEN') {
          throw error;
        }
        const labels = await queryClient.fetchQuery({
          ...projectLabelsQuery(organizationId, projectKey),
          staleTime: 0,
        });
        const existing = labels.find((label) => label.name.toLowerCase() === name.toLowerCase());
        if (!existing) throw error;
        return existing;
      }
    },
    onSuccess: (label) => {
      queryClient.setQueryData<Label[]>(labelKeys.list(organizationId, projectKey), (labels = []) =>
        labels.some(({ id }) => id === label.id) ? labels : [...labels, label],
      );
    },
  });
}
