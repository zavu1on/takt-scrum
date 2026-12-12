import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { authProvidersQuery } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { toLocale } from '@/shared/i18n';
import { Button } from '@/shared/ui/button';

const LABEL_KEYS = {
  'sign-in': 'github.signIn',
  'sign-up': 'github.signUp',
} as const;

interface SignInWithGithubButtonProps {
  mode: keyof typeof LABEL_KEYS;
  /** Where the browser goes after the sign-in or sign-up. It is an in-app path. */
  callbackURL?: string;
}

/** Starts the GitHub OAuth flow. It renders nothing when GitHub sign-in is disabled. */
export function SignInWithGithubButton({ mode, callbackURL = '/' }: SignInWithGithubButtonProps) {
  const { t, i18n } = useTranslation('auth');
  const { data: providers } = useQuery(authProvidersQuery);
  const { pathname } = useLocation();
  const [pending, setPending] = useState(false);

  if (!providers?.github) return null;

  async function start() {
    setPending(true);
    // On success the client redirects the browser to GitHub, so the button stays disabled.
    const { error } = await authClient.signIn.social({
      provider: 'github',
      callbackURL,
      newUserCallbackURL: callbackURL,
      errorCallbackURL: pathname,
      // Only explicit sign-up may create an account (backend sets `disableImplicitSignUp`).
      ...(mode === 'sign-up' && { requestSignUp: true }),
      additionalData: {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        locale: toLocale(i18n.language),
      },
    });
    if (error) setPending(false);
  }

  return (
    <Button type="button" variant="outline" disabled={pending} onClick={start}>
      {t(LABEL_KEYS[mode])}
    </Button>
  );
}
