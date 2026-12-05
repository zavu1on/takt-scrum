import type { QueryClient } from '@tanstack/react-query';
import { redirect, type LoaderFunctionArgs } from 'react-router';
import { currentUserQuery } from '@/entities/session';

// Always ask the server: the session may have ended in another tab.
const fetchCurrentUser = (queryClient: QueryClient) =>
  queryClient.fetchQuery({ ...currentUserQuery, staleTime: 0 });

export function requireUser(queryClient: QueryClient) {
  return async ({ request }: LoaderFunctionArgs) => {
    const user = await fetchCurrentUser(queryClient);
    if (!user) {
      const { pathname, search } = new URL(request.url);
      throw redirect(`/login?redirectTo=${encodeURIComponent(pathname + search)}`);
    }
    return null;
  };
}

export function requireGuest(queryClient: QueryClient) {
  return async () => {
    const user = await fetchCurrentUser(queryClient);
    if (user) throw redirect('/onboarding');
    return null;
  };
}

export function redirectFromRoot(queryClient: QueryClient) {
  return async () => {
    const user = await fetchCurrentUser(queryClient);
    throw redirect(user ? '/onboarding' : '/login');
  };
}
