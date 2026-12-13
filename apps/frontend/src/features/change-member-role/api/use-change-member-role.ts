import {
  memberResponseSchema,
  type ChangeMemberRoleRequest,
  type MemberResponse,
  type MembersResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { memberKeys } from '@/entities/member';
import { apiFetch } from '@/shared/api/http';

/** Sends `PATCH /api/organizations/:orgId/members/:membershipId` and puts the updated member into the list. */
export function useChangeMemberRole(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    MemberResponse,
    Error,
    { membershipId: string; role: ChangeMemberRoleRequest['role'] }
  >({
    mutationFn: ({ membershipId, role }) =>
      apiFetch(`/organizations/${organizationId}/members/${membershipId}`, {
        method: 'PATCH',
        body: { role },
        schema: memberResponseSchema,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData<MembersResponse>(memberKeys.list(organizationId), (members) =>
        members?.map((member) => (member.membershipId === updated.membershipId ? updated : member)),
      );
      return queryClient.invalidateQueries({ queryKey: memberKeys.list(organizationId) });
    },
    // A rejected change may mean the list is stale, so the list is read again.
    onError: () => queryClient.invalidateQueries({ queryKey: memberKeys.list(organizationId) }),
  });
}
