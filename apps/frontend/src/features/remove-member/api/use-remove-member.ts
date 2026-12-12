import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { memberKeys } from '@/entities/member';
import { apiFetch } from '@/shared/api/http';

/** Sends `DELETE /api/organizations/:orgId/members/:membershipId` and refreshes the member list. */
export function useRemoveMember(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (membershipId) =>
      apiFetch(`/organizations/${organizationId}/members/${membershipId}`, {
        method: 'DELETE',
        schema: z.void(),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: memberKeys.list(organizationId) }),
  });
}
