import {
  exampleProjectResponseSchema,
  type CreateExampleProjectRequest,
  type ExampleProjectResponse,
  type MyOrganizationsResponse,
} from '@takt/contracts';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { organizationKeys } from '@/entities/organization';
import { projectKeys } from '@/entities/project';
import { apiFetch, ApiRequestError } from '@/shared/api/http';

const loadKey = (organizationId: string) => ['load-example-project', organizationId];

/** Tells that the example of the organization is being created, also after the home was left. */
export function useIsLoadingExampleProject(organizationId: string): boolean {
  return useIsMutating({ mutationKey: loadKey(organizationId) }) > 0;
}

/**
 * Sends `POST /api/organizations/:orgId/projects/example` and opens the backlog of the new project,
 * but only if the caller is still on the screen. The mutation stays pending until that is done.
 */
export function useLoadExampleProject(organization: MyOrganizationsResponse[number]) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation(['organizations', 'projects']);
  // `onSuccess` runs even after unmount, and the user may be busy elsewhere by then.
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  return useMutation<ExampleProjectResponse, Error, CreateExampleProjectRequest>({
    mutationKey: loadKey(organization.id),
    mutationFn: (request) =>
      apiFetch(`/organizations/${organization.id}/projects/example`, {
        method: 'POST',
        body: request,
        schema: exampleProjectResponseSchema,
      }),
    onSuccess: async ({ key }) => {
      // Navigate first: the fresh list would replace the empty state with the home sections.
      if (isMounted.current) await navigate(`/o/${organization.slug}/p/${key}/backlog`);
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
