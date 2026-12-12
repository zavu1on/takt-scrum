import { invitationLinkResponseSchema } from '@takt/contracts';
import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

/** Loads `GET /api/organizations/:orgId/invitations/:id/link` and puts the link into the clipboard. */
export function useCopyInvitationLink(organizationId: string) {
  return useMutation<void, Error, string>({
    mutationFn: async (invitationId) => {
      const { url } = await apiFetch(
        `/organizations/${organizationId}/invitations/${invitationId}/link`,
        { schema: invitationLinkResponseSchema },
      );
      await navigator.clipboard.writeText(url);
    },
  });
}
