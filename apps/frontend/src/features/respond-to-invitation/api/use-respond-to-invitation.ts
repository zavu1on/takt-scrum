import { organizationResponseSchema } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { invitationKeys } from '@/entities/invitation';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/**
 * After a reply the organization list and the incoming invitations are stale.
 * The invitation preview is left alone on purpose: refetching it would turn the page of the
 * answered invitation into «недействительно» and unmount it before it navigates away.
 */
function useInvalidateAfterReply() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: organizationKeys.all }),
      queryClient.invalidateQueries({ queryKey: invitationKeys.incoming() }),
    ]);
}

/** Accepts an incoming invitation by its id. Resolves with the organization the user joined. */
export function useAcceptInvitation() {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiFetch(`/me/invitations/${invitationId}/accept`, {
        method: 'POST',
        schema: organizationResponseSchema,
      }),
    onSuccess: invalidate,
  });
}

/** Declines an incoming invitation by its id. */
export function useDeclineInvitation() {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiFetch(`/me/invitations/${invitationId}/decline`, { method: 'POST', schema: z.void() }),
    onSuccess: invalidate,
  });
}

/** Accepts an invitation by the token of its link. Resolves with the organization the user joined. */
export function useAcceptInvitationByToken() {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (token: string) =>
      apiFetch(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        schema: organizationResponseSchema,
      }),
    onSuccess: invalidate,
  });
}

/** Declines an invitation by the token of its link. */
export function useDeclineInvitationByToken() {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (token: string) =>
      apiFetch(`/invitations/${encodeURIComponent(token)}/decline`, {
        method: 'POST',
        schema: z.void(),
      }),
    onSuccess: invalidate,
  });
}
