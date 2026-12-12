import { currentUserResponseSchema, type CurrentUserResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQuery } from '@/entities/session';
import { apiFetch } from '@/shared/api/http';

/** Sends the cropped image as `PUT /api/me/avatar` and puts the new profile into the `currentUser` cache. */
export function useUploadAvatarMutation() {
  const queryClient = useQueryClient();
  return useMutation<CurrentUserResponse, Error, Blob>({
    mutationFn: (image) => {
      const form = new FormData();
      form.set('file', image, 'avatar.webp');
      return apiFetch('/me/avatar', {
        method: 'PUT',
        body: form,
        schema: currentUserResponseSchema,
      });
    },
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
