import { labelsResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const labelKeys = {
  all: (orgId: string) => ['labels', orgId] as const,
  list: (orgId: string, projectKey: string) => [...labelKeys.all(orgId), projectKey] as const,
};

/** Loads the labels of a project. */
export const projectLabelsQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: labelKeys.list(orgId, projectKey),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/labels`, {
        schema: labelsResponseSchema,
      }),
  });
