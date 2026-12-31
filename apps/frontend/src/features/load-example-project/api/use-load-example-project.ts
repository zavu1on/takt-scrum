import {
  exampleProjectResponseSchema,
  type CreateExampleProjectRequest,
  type ExampleProjectResponse,
  type MyOrganizationsResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { organizationKeys } from '@/entities/organization';
import { projectKeys } from '@/entities/project';
import { apiFetch, ApiRequestError } from '@/shared/api/http';

/**
 * Sends `POST /api/organizations/:orgId/projects/example` and opens the backlog of the new project.
 * The mutation stays pending until both are done.
 */
export function useLoadExampleProject(organization: MyOrganizationsResponse[number]) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation(['organizations', 'projects']);
  return useMutation<ExampleProjectResponse, Error, CreateExampleProjectRequest>({
    mutationFn: (request) =>
      apiFetch(`/organizations/${organization.id}/projects/example`, {
        method: 'POST',
        body: request,
        schema: exampleProjectResponseSchema,
      }),
    onSuccess: async ({ key }) => {
      // Navigate first: the fresh list would replace the empty state with the home sections.
      await navigate(`/o/${organization.slug}/p/${key}/backlog`);
      await queryClient.invalidateQueries({ queryKey: projectKeys.all(organization.id) });
    },
    onError: (error) => {
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      if (code !== 'PROJECT_CREATION_FORBIDDEN') {
        toast.error(t('home.empty.loadExampleFailed'));
        return;
      }
      toast.error(t('projects:create.forbidden'));
      // The flag of the organization was switched off, so the cached one is stale.
      void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organization.id) });
    },
  });
}
