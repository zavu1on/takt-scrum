import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { authProvidersQuery, linkedAccountsQuery } from '@/entities/session';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

/** Links GitHub to the signed-in user. It renders nothing when GitHub is off or already linked. */
export function LinkGithubButton() {
  const { data: providers } = useQuery(authProvidersQuery);
  const { data: linked } = useQuery(linkedAccountsQuery);
  const [pending, setPending] = useState(false);

  if (!providers?.github || !linked || linked.includes('github')) return null;

  async function link() {
    setPending(true);
    // On success the client redirects the browser to GitHub, so the button stays disabled.
    const { error } = await authClient.linkSocial({
      provider: 'github',
      callbackURL: '/onboarding',
      errorCallbackURL: '/onboarding',
    });
    if (error) setPending(false);
  }

  return (
    <Button type="button" variant="outline" disabled={pending} onClick={link}>
      Привязать GitHub
    </Button>
  );
}
