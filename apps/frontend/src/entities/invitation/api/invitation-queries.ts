import {
  incomingInvitationsResponseSchema,
  invitationPreviewResponseSchema,
  sentInvitationsResponseSchema,
} from '@takt/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const invitationKeys = {
  all: ['invitations'] as const,
  incoming: () => [...invitationKeys.all, 'incoming'] as const,
  preview: (token: string) => [...invitationKeys.all, 'preview', token] as const,
  sent: (organizationId: string) => [...invitationKeys.all, 'sent', organizationId] as const,
};

/** Loads the pending invitations addressed to the current user. Empty while the email is unverified. */
export const incomingInvitationsQuery = queryOptions({
  queryKey: invitationKeys.incoming(),
  queryFn: () => apiFetch('/me/invitations', { schema: incomingInvitationsResponseSchema }),
});

export function useIncomingInvitations() {
  return useQuery(incomingInvitationsQuery);
}

/** Loads the invitations the organization has sent, except accepted ones. Only owners and admins use it. */
export const sentInvitationsQuery = (organizationId: string) =>
  queryOptions({
    queryKey: invitationKeys.sent(organizationId),
    queryFn: () =>
      apiFetch(`/organizations/${organizationId}/invitations`, {
        schema: sentInvitationsResponseSchema,
      }),
  });

/** Loads what the invitation link shows. It is public, so it works for a guest too. */
export const invitationPreviewQuery = (token: string) =>
  queryOptions({
    queryKey: invitationKeys.preview(token),
    queryFn: () =>
      apiFetch(`/invitations?token=${encodeURIComponent(token)}`, {
        schema: invitationPreviewResponseSchema,
      }),
  });
