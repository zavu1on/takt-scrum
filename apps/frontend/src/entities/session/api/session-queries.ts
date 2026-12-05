import { authProvidersResponseSchema, currentUserResponseSchema } from '@takt/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { authClient } from '@/shared/api/auth-client';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

export const sessionKeys = {
  all: ['session'] as const,
  currentUser: () => [...sessionKeys.all, 'current-user'] as const,
  authProviders: () => [...sessionKeys.all, 'auth-providers'] as const,
  linkedAccounts: () => [...sessionKeys.all, 'linked-accounts'] as const,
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

/** Loads which sign-in providers are enabled. It is public, so it works without a session. */
export const authProvidersQuery = queryOptions({
  queryKey: sessionKeys.authProviders(),
  queryFn: () => apiFetch('/auth-providers', { schema: authProvidersResponseSchema }),
  staleTime: 5 * 60_000,
});

/** Loads the sign-in methods linked to the current user, as provider ids (`credential`, `github`). */
export const linkedAccountsQuery = queryOptions({
  queryKey: sessionKeys.linkedAccounts(),
  queryFn: async () => {
    const { data, error } = await authClient.listAccounts();
    if (error || !data) throw new Error(error?.message ?? 'Could not load linked accounts');
    return data.map((account) => account.providerId);
  },
});
