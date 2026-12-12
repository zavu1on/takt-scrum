import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useAuthErrorText, useCurrentUser } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

const VERIFIED_CALLBACK = '/me/profile?emailVerified=true';
const RESULT_TOAST_ID = 'email-verification-result';

/**
 * Shows the result of following the verification link as a toast and removes the flag from the address,
 * so a reload does not show it again.
 */
function useVerificationResultToast() {
  const { t } = useTranslation('auth');
  const [searchParams, setSearchParams] = useSearchParams();
  // `error` belongs to this result only together with `emailVerified`. Without it the
  // parameter comes from a failed GitHub link and is shown by the security section.
  const hasResult = searchParams.has('emailVerified');
  const failed = searchParams.has('error');

  useEffect(() => {
    if (!hasResult) return;
    // A fixed id keeps a double effect run (React Strict Mode) from showing two toasts.
    if (failed) toast.error(t('verification.linkInvalid'), { id: RESULT_TOAST_ID });
    else toast.success(t('verification.verified'), { id: RESULT_TOAST_ID });
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete('emailVerified');
        next.delete('error');
        return next;
      },
      { replace: true },
    );
  }, [hasResult, failed, t, setSearchParams]);
}

/** Shows the verification result and, for an unverified email, a banner with a resend button. */
export function EmailVerification() {
  const { t } = useTranslation('auth');
  const authErrorText = useAuthErrorText();
  const { data: user } = useCurrentUser();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  useVerificationResultToast();

  async function resend(email: string) {
    setPending(true);
    setServerError(null);
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: VERIFIED_CALLBACK,
    });
    setPending(false);
    if (error) {
      setServerError(authErrorText(error));
      return;
    }
    setSentTo(email);
  }

  if (!user || user.emailVerified) return null;

  return (
    <div className="border-b border-warning/40 bg-warning-soft text-warning-text animate-in fade-in slide-in-from-top-2 duration-(--duration-panel) ease-(--ease-soft)">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-3 text-sm md:flex-row md:items-center md:justify-between md:px-6">
        <div className="flex flex-col gap-0.5">
          <p className="font-medium">{t('verification.notVerified')}</p>
          {sentTo ? (
            <p key="sent" role="status" className="animate-in fade-in duration-(--duration-micro)">
              {t('verification.sentTo', { email: sentTo })}
            </p>
          ) : (
            <p key="hint">{t('verification.checkMail', { email: user.email })}</p>
          )}
          {serverError && <p role="alert">{serverError}</p>}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full md:w-auto"
          disabled={pending}
          onClick={() => resend(user.email)}
        >
          {pending && <Loader2 data-icon="inline-start" className="animate-spin" />}
          {t('verification.resend')}
        </Button>
      </div>
    </div>
  );
}
