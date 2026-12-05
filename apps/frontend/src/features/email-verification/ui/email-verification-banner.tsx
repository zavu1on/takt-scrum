import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { authErrorText, useCurrentUser } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';

const VERIFIED_CALLBACK = '/onboarding?emailVerified=true';

/** Shows the result of following the verification link, read from the query. */
function VerificationResult() {
  const [searchParams] = useSearchParams();
  // `error` belongs to this message only together with `emailVerified`. Without it the
  // parameter comes from a failed GitHub link and is shown by the security block.
  if (!searchParams.has('emailVerified')) return null;
  if (searchParams.has('error')) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Ссылка подтверждения недействительна или устарела</AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert role="status">
      <AlertDescription>Email подтверждён</AlertDescription>
    </Alert>
  );
}

/** Shows the verification result and, for an unverified email, a banner with a resend button. */
export function EmailVerification() {
  const { data: user } = useCurrentUser();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function resend(email: string) {
    setPending(true);
    setServerError(null);
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: VERIFIED_CALLBACK,
    });
    setPending(false);
    if (error) {
      setServerError(authErrorText(error.code));
      return;
    }
    setSentTo(email);
  }

  return (
    <>
      <VerificationResult />
      {user && !user.emailVerified && (
        <Alert>
          <AlertTitle>Email не подтверждён</AlertTitle>
          <AlertDescription>
            <div className="flex flex-col items-start gap-2">
              {sentTo && <p role="status">Письмо отправлено на {sentTo}</p>}
              {serverError && <p role="alert">{serverError}</p>}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => resend(user.email)}
              >
                Отправить письмо ещё раз
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}
