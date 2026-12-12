import type { QueryClient } from '@tanstack/react-query';
import { redirect, type LoaderFunctionArgs } from 'react-router';
import { organizationsQuery } from '@/entities/organization';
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

/** Signed-in users leave the guest pages for the root, which picks their organization. */
export function requireGuest(queryClient: QueryClient) {
  return async () => {
    const user = await fetchCurrentUser(queryClient);
    if (user) throw redirect('/');
    return null;
  };
}

/** The root sends a guest to login, a user to the first organization of their list, or to onboarding when there is none. */
export function redirectFromRoot(queryClient: QueryClient) {
  return async () => {
    const user = await fetchCurrentUser(queryClient);
    if (!user) throw redirect('/login');
    const organizations = await queryClient.fetchQuery({ ...organizationsQuery, staleTime: 0 });
    const [first] = organizations;
    throw redirect(first ? `/o/${first.slug}` : '/onboarding');
  };
}

/** Loads the session without a redirect, for pages that open to a guest and to a user. */
export function loadCurrentUser(queryClient: QueryClient) {
  return async () => {
    await fetchCurrentUser(queryClient);
    return null;
  };
}
