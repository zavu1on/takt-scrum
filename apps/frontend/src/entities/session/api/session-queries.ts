import { currentUserResponseSchema } from '@takt/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

export const sessionKeys = {
  all: ['session'] as const,
  currentUser: () => [...sessionKeys.all, 'current-user'] as const,
};

/** Loads the current user. A `401` means "no session", so it resolves to `null`. */
export const currentUserQuery = queryOptions({
  queryKey: sessionKeys.currentUser(),
  queryFn: async () => {
    try {
      return await apiFetch('/me', { schema: currentUserResponseSchema });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) return null;
      throw error;
    }
  },
});

export function useCurrentUser() {
  return useQuery(currentUserQuery);
}
