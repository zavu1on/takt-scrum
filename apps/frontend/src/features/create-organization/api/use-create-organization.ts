import {
  organizationResponseSchema,
  type CreateOrganizationRequest,
  type OrganizationResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations`. The list of organizations is refreshed before the mutation resolves. */
export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation<OrganizationResponse, Error, CreateOrganizationRequest>({
    mutationFn: (request) =>
      apiFetch('/organizations', {
        method: 'POST',
        body: request,
        schema: organizationResponseSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: organizationKeys.list() }),
  });
}
