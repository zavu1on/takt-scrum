import {
  projectKeyAvailabilityResponseSchema,
  projectMembersResponseSchema,
  projectResponseSchema,
  projectsResponseSchema,
} from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const projectKeys = {
  all: (orgId: string) => ['projects', orgId] as const,
  list: (orgId: string) => [...projectKeys.all(orgId), 'list'] as const,
  detail: (orgId: string, key: string) => [...projectKeys.all(orgId), 'detail', key] as const,
  members: (orgId: string, key: string) => [...projectKeys.all(orgId), 'members', key] as const,
  keyAvailability: (orgId: string, key: string) =>
    [...projectKeys.all(orgId), 'key-availability', key] as const,
};

/** Loads all projects of an organization in the order of «Недавних». */
export const projectsQuery = (orgId: string) =>
  queryOptions({
    queryKey: projectKeys.list(orgId),
    queryFn: () => apiFetch(`/organizations/${orgId}/projects`, { schema: projectsResponseSchema }),
  });

/** Loads one project by its key. */
export const projectQuery = (orgId: string, key: string) =>
  queryOptions({
    queryKey: projectKeys.detail(orgId, key),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(key)}`, {
        schema: projectResponseSchema,
      }),
  });

/** Asks whether a project key is free. */
export const projectKeyAvailabilityQuery = (orgId: string, key: string) =>
  queryOptions({
    queryKey: projectKeys.keyAvailability(orgId, key),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/key-availability?${new URLSearchParams({ key })}`,
        {
          schema: projectKeyAvailabilityResponseSchema,
        },
      ),
  });

/** Loads the members of a project. */
export const projectMembersQuery = (orgId: string, key: string) =>
  queryOptions({
    queryKey: projectKeys.members(orgId, key),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(key)}/members`, {
        schema: projectMembersResponseSchema,
      }),
  });
