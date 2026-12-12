import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { authClient } from '@/shared/api/auth-client';
import { DropdownMenuItem } from '@/shared/ui/dropdown-menu';

/** The «Выйти» item of the user menu. It ends the session and forgets every cached query. */
export function SignOutMenuItem() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await authClient.signOut();
    // Drop every cached query so the next user never sees this user's data.
    queryClient.clear();
    await navigate('/login');
  }

  return (
    <DropdownMenuItem onSelect={() => void signOut()}>
      <LogOut />
      {t('signOut')}
    </DropdownMenuItem>
  );
}
