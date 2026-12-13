import {
  sentInvitationsResponseSchema,
  type InviteMembersRequest,
  type SentInvitationsResponse,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invitationKeys } from '@/entities/invitation';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations/:orgId/invitations` and refreshes the sent invitations of the organization. */
export function useInviteMembers(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<SentInvitationsResponse, Error, InviteMembersRequest>({
    mutationFn: (request) =>
      apiFetch(`/organizations/${organizationId}/invitations`, {
        method: 'POST',
        body: request,
        schema: sentInvitationsResponseSchema,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invitationKeys.sent(organizationId) }),
  });
}
