import {
  organizationResponseSchema,
  type OrganizationResponse,
  type UpdateOrganizationRequest,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `PATCH /api/organizations/:orgId`. The list of organizations is refreshed before the
 * mutation resolves, so the switcher and a new address are ready when the caller continues.
 */
export function useUpdateOrganizationSettings(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<OrganizationResponse, Error, UpdateOrganizationRequest>({
    mutationFn: (changes) =>
      apiFetch(`/organizations/${organizationId}`, {
        method: 'PATCH',
        body: changes,
        schema: organizationResponseSchema,
      }),
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationKeys.detail(organizationId), organization);
      return queryClient.invalidateQueries({ queryKey: organizationKeys.list() });
    },
  });
}
