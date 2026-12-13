import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';
import { FieldError } from '@/shared/ui/field';

interface SetPasswordButtonProps {
  email: string;
}

/** For a user without a password: sends the password reset letter to the user's own email. */
export function SetPasswordButton({ email }: SetPasswordButtonProps) {
  const { t } = useTranslation('security');
  const authErrorText = useAuthErrorText();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function send() {
    setPending(true);
    setServerError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: '/reset' });
    setPending(false);
    if (error) {
      setServerError(authErrorText(error));
      return;
    }
    setSentTo(email);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" variant="outline" disabled={pending} onClick={send}>
        {t('setPassword.button')}
      </Button>
      {serverError && <FieldError role="alert">{serverError}</FieldError>}
      {sentTo && (
        <p role="status" className="text-sm">
          {t('setPassword.sentTo', { email: sentTo })}
        </p>
      )}
    </div>
  );
}
