import type { DeleteAccountRequest } from '@takt/contracts';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { apiFetch } from '@/shared/api/http';

/** Sends `DELETE /api/me`. The server answers `204` and clears the session cookie. */
export function useDeleteAccountMutation() {
  return useMutation<void, Error, DeleteAccountRequest>({
    mutationFn: (proof) => apiFetch('/me', { method: 'DELETE', body: proof, schema: z.void() }),
  });
}
