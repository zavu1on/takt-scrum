import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthErrorText } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

/** Replaces the invite form while the email of the viewer is not verified, with a button to send the letter again. */
export function UnverifiedEmailNotice({
  email,
  callbackPath,
}: {
  email: string;
  callbackPath: string;
}) {
  const { t } = useTranslation('invitations');
  const authErrorText = useAuthErrorText();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function resend() {
    setPending(true);
    setServerError(null);
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: callbackPath });
    setPending(false);
    if (error) setServerError(authErrorText(error));
    else setSentTo(email);
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p>{t('invite.unverified')}</p>
      {sentTo && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('verify.sentTo', { email: sentTo })}
        </p>
      )}
      {serverError && (
        <p role="alert" className="text-sm text-destructive">
          {serverError}
        </p>
      )}
      <Button type="button" variant="outline" disabled={pending} onClick={() => void resend()}>
        {pending && <Loader2 data-icon="inline-start" className="animate-spin" />}
        {t('verify.resend')}
      </Button>
    </div>
  );
}
