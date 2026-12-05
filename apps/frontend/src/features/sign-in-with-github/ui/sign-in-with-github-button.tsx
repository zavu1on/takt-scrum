import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { authProvidersQuery } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

const LABELS = {
  'sign-in': 'Войти через GitHub',
  'sign-up': 'Зарегистрироваться через GitHub',
} as const;

interface SignInWithGithubButtonProps {
  mode: keyof typeof LABELS;
}

/** Starts the GitHub OAuth flow. It renders nothing when GitHub sign-in is disabled. */
export function SignInWithGithubButton({ mode }: SignInWithGithubButtonProps) {
  const { data: providers } = useQuery(authProvidersQuery);
  const { pathname } = useLocation();
  const [pending, setPending] = useState(false);

  if (!providers?.github) return null;

  async function start() {
    setPending(true);
    // On success the client redirects the browser to GitHub, so the button stays disabled.
    const { error } = await authClient.signIn.social({
      provider: 'github',
      callbackURL: '/onboarding',
      newUserCallbackURL: '/onboarding',
      errorCallbackURL: pathname,
      // Only explicit sign-up may create an account (backend sets `disableImplicitSignUp`).
      ...(mode === 'sign-up' && { requestSignUp: true }),
      additionalData: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    });
    if (error) setPending(false);
  }

  return (
    <Button type="button" variant="outline" disabled={pending} onClick={start}>
      {LABELS[mode]}
    </Button>
  );
}
