import { organizationResponseSchema, type OrganizationResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/** Puts the new organization into the detail cache and refreshes the list, where the switcher takes the logo from. */
function useSaveOrganization(organizationId: string) {
  const queryClient = useQueryClient();
  return (organization: OrganizationResponse) => {
    queryClient.setQueryData(organizationKeys.detail(organizationId), organization);
    return queryClient.invalidateQueries({ queryKey: organizationKeys.list() });
  };
}

/** Sends the picture as `PUT /api/organizations/:orgId/logo`. The server crops and converts it. */
export function useUploadOrganizationLogo(organizationId: string) {
  const save = useSaveOrganization(organizationId);
  return useMutation<OrganizationResponse, Error, File>({
    mutationFn: (file) => {
      const form = new FormData();
      form.set('file', file, file.name);
      return apiFetch(`/organizations/${organizationId}/logo`, {
        method: 'PUT',
        body: form,
        schema: organizationResponseSchema,
      });
    },
    onSuccess: save,
  });
}

/** Sends `DELETE /api/organizations/:orgId/logo`. */
export function useRemoveOrganizationLogo(organizationId: string) {
  const save = useSaveOrganization(organizationId);
  return useMutation<OrganizationResponse, Error, void>({
    mutationFn: () =>
      apiFetch(`/organizations/${organizationId}/logo`, {
        method: 'DELETE',
        schema: organizationResponseSchema,
      }),
    onSuccess: save,
  });
}
