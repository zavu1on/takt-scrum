import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { organizationKeys } from '@/entities/organization';
import { apiFetch } from '@/shared/api/http';

/**
 * Tells the server that the user opened an organization, every time the organization changes.
 * Afterwards the organization list is reloaded, because the server sorts it by the last visit.
 * @param organizationId The opened organization, or `undefined` while it is unknown.
 */
export function useRecordOrganizationVisit(organizationId: string | undefined) {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/organizations/${id}/visit`, { method: 'PUT', schema: z.void() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: organizationKeys.list() }),
  });
  const recorded = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!organizationId || recorded.current === organizationId) return;
    recorded.current = organizationId;
    mutate(organizationId);
  }, [organizationId, mutate]);
}
