import { organizationResponseSchema, type OrganizationResponse } from '@takt/contracts';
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

/**
 * What the caller does with the result of a reply. The callbacks belong to the mutation, not to
 * `mutate()`: the refetched lists can remove the calling row before the mutation settles, and
 * TanStack Query drops the `mutate()` callbacks of an unmounted component.
 */
interface ReplyCallbacks<TData> {
  /** Runs after the stale lists have been refetched. */
  onSuccess?: (data: TData) => void;
  onError?: () => void;
}

/** Accepts an incoming invitation by its id. Resolves with the organization the user joined. */
export function useAcceptInvitation({
  onSuccess,
  onError,
}: ReplyCallbacks<OrganizationResponse> = {}) {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiFetch(`/me/invitations/${invitationId}/accept`, {
        method: 'POST',
        schema: organizationResponseSchema,
      }),
    onSuccess: async (joined) => {
      await invalidate();
      onSuccess?.(joined);
    },
    onError,
  });
}

/** Declines an incoming invitation by its id. */
export function useDeclineInvitation({ onError }: Pick<ReplyCallbacks<void>, 'onError'> = {}) {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiFetch(`/me/invitations/${invitationId}/decline`, { method: 'POST', schema: z.void() }),
    onSuccess: invalidate,
    onError,
  });
}

/** Accepts an invitation by the token of its link. Resolves with the organization the user joined. */
export function useAcceptInvitationByToken({
  onSuccess,
  onError,
}: ReplyCallbacks<OrganizationResponse> = {}) {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (token: string) =>
      apiFetch(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        schema: organizationResponseSchema,
      }),
    onSuccess: async (joined) => {
      await invalidate();
      onSuccess?.(joined);
    },
    onError,
  });
}

/** Declines an invitation by the token of its link. */
export function useDeclineInvitationByToken({ onSuccess, onError }: ReplyCallbacks<void> = {}) {
  const invalidate = useInvalidateAfterReply();
  return useMutation({
    mutationFn: (token: string) =>
      apiFetch(`/invitations/${encodeURIComponent(token)}/decline`, {
        method: 'POST',
        schema: z.void(),
      }),
    onSuccess: async () => {
      await invalidate();
      onSuccess?.();
    },
    onError,
  });
}
