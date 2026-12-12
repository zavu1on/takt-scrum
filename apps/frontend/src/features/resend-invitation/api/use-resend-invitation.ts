import { sentInvitationResponseSchema, type SentInvitationResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { invitationKeys } from '@/entities/invitation';
import { apiFetch } from '@/shared/api/http';

/** Sends `POST /api/organizations/:orgId/invitations/:id/resend` and refreshes the sent invitations. */
export function useResendInvitation(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation<SentInvitationResponse, Error, string>({
    mutationFn: (invitationId) =>
      apiFetch(`/organizations/${organizationId}/invitations/${invitationId}/resend`, {
        method: 'POST',
        schema: sentInvitationResponseSchema,
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: invitationKeys.sent(organizationId) }),
  });
}
