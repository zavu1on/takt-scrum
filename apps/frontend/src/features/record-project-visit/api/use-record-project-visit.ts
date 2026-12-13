import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { projectKeys } from '@/entities/project';
import { apiFetch } from '@/shared/api/http';

/**
 * Tells the server that the user opened a project, once for every project.
 * Afterwards the project list is reloaded, because the server sorts it by the last opening.
 * @param organizationId The current organization.
 * @param project The opened project, or `undefined` while it is unknown.
 */
export function useRecordProjectVisit(
  organizationId: string | undefined,
  project: { id: string; key: string } | undefined,
) {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: ({ orgId, key }: { orgId: string; key: string }) =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(key)}/visit`, {
        method: 'PUT',
        schema: z.void(),
      }),
    onSuccess: (_data, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: projectKeys.list(orgId) }),
  });
  const recorded = useRef<string | undefined>(undefined);
  const projectId = project?.id;
  const projectKey = project?.key;

  useEffect(() => {
    if (!organizationId || !projectId || !projectKey || recorded.current === projectId) return;
    recorded.current = projectId;
    mutate({ orgId: organizationId, key: projectKey });
  }, [organizationId, projectId, projectKey, mutate]);
}
