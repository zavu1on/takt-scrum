import {
  currentUserResponseSchema,
  type CurrentUserResponse,
  type UpdateProfileRequest,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQuery } from '@/entities/session';
import { apiFetch } from '@/shared/api/http';

/** Sends `PATCH /api/me` and puts the answer into the `currentUser` cache, so every tab shows the same profile. */
export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation<CurrentUserResponse, Error, UpdateProfileRequest>({
    mutationFn: (changes) =>
      apiFetch('/me', { method: 'PATCH', body: changes, schema: currentUserResponseSchema }),
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
