import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { authClient } from '@/shared/api/auth-client';
import { Button } from '@/shared/ui/button';

export function SignOutButton() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await authClient.signOut();
      // Drop every cached query so the next user never sees this user's data.
      queryClient.clear();
      await navigate('/login');
    } finally {
      setPending(false);
    }
  }

  return (
    <Button variant="outline" disabled={pending} onClick={signOut}>
      Выйти
    </Button>
  );
}
