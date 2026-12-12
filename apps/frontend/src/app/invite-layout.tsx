import { useCurrentUser } from '@/entities/session';
import { AppLayout } from './app-layout';
import { GuestLayout } from './guest-layout';

/** The invitation page has no session guard: a guest gets the guest layout and a user the app layout. */
export function InviteLayout() {
  const { data: user } = useCurrentUser();
  return user ? <AppLayout /> : <GuestLayout />;
}
