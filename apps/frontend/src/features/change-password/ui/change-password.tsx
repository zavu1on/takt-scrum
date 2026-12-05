import { useQuery } from '@tanstack/react-query';
import { linkedAccountsQuery, useCurrentUser } from '@/entities/session';
import { ChangePasswordForm } from './change-password-form';
import { SetPasswordButton } from './set-password-button';

/** Shows the change form for a user with a password, or «Задать пароль» for a user without one. */
export function ChangePassword() {
  const { data: user } = useCurrentUser();
  const { data: linked } = useQuery(linkedAccountsQuery);
  if (!user || !linked) return null;
  return linked.includes('credential') ? (
    <ChangePasswordForm />
  ) : (
    <SetPasswordButton email={user.email} />
  );
}
