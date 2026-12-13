import { organizationResponseSchema, type OrganizationResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { memberKeys } from '@/entities/member';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations/:orgId/ownership-transfer` with the membership of the new owner. */
export function useTransferOwnership(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<OrganizationResponse, Error, string>({
    mutationFn: (membershipId) =>
      apiFetch(`/organizations/${organizationId}/ownership-transfer`, {
        method: 'POST',
        body: { membershipId },
        schema: organizationResponseSchema,
      }),
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationKeys.detail(organizationId), organization);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: organizationKeys.list() }),
        queryClient.invalidateQueries({ queryKey: memberKeys.list(organizationId) }),
      ]);
    },
  });
}
