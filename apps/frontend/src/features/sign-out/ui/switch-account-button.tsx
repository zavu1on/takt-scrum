import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

interface SwitchAccountButtonProps {
  /** The in-app path the login page returns to after the next sign-in. */
  returnTo: string;
}

/** Ends the session and opens the login page that returns to `returnTo`. */
export function SwitchAccountButton({ returnTo }: SwitchAccountButtonProps) {
  const { t } = useTranslation('invitations');
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function switchAccount() {
    await authClient.signOut();
    // Drop every cached query so the next user never sees this user's data.
    queryClient.clear();
    await navigate(`/login?redirectTo=${encodeURIComponent(returnTo)}`);
  }

  return (
    <Button type="button" variant="outline" onClick={() => void switchAccount()}>
      {t('page.switchAccount')}
    </Button>
  );
}
