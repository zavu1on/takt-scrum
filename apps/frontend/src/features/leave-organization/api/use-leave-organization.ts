import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `POST /api/organizations/:orgId/leave`. The caches are not touched here: while the user
 * still stands on the organization page, a fresh list would show «Организация не найдена».
 * The caller leaves the page first, and the root route loads the list again.
 */
export function useLeaveOrganization(organizationId: string) {
  return useMutation<void, Error, void>({
    mutationFn: () =>
      apiFetch(`/organizations/${organizationId}/leave`, { method: 'POST', schema: z.void() }),
  });
}
