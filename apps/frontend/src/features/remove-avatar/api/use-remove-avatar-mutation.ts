import { currentUserResponseSchema, type CurrentUserResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQuery } from '@/entities/session';
import { apiFetch } from '@/shared/api/http';

/** Sends `DELETE /api/me/avatar` and puts the new profile into the `currentUser` cache. */
export function useRemoveAvatarMutation() {
  const queryClient = useQueryClient();
  return useMutation<CurrentUserResponse, Error, void>({
    mutationFn: () =>
      apiFetch('/me/avatar', { method: 'DELETE', schema: currentUserResponseSchema }),
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
