import {
  myOrganizationsResponseSchema,
  organizationResponseSchema,
  slugAvailabilityResponseSchema,
} from '@takt/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const organizationKeys = {
  all: ['organizations'] as const,
  list: () => [...organizationKeys.all, 'list'] as const,
  detail: (id: string) => [...organizationKeys.all, 'detail', id] as const,
  slugAvailability: (slug: string, organizationId?: string) =>
    [...organizationKeys.all, 'slug-availability', slug, organizationId ?? null] as const,
};

/** Loads the organizations of the current user, the last visited first. */
export const organizationsQuery = queryOptions({
  queryKey: organizationKeys.list(),
  queryFn: () => apiFetch('/organizations', { schema: myOrganizationsResponseSchema }),
});

export function useOrganizations() {
  return useQuery(organizationsQuery);
}

/** Loads one organization with its settings. */
export const organizationQuery = (id: string) =>
  queryOptions({
    queryKey: organizationKeys.detail(id),
    queryFn: () => apiFetch(`/organizations/${id}`, { schema: organizationResponseSchema }),
  });

/**
 * Asks whether a slug is free.
 * @param organizationId The organization that keeps its own slug, when the slug is edited.
 */
export const slugAvailabilityQuery = (slug: string, organizationId?: string) =>
  queryOptions({
    queryKey: organizationKeys.slugAvailability(slug, organizationId),
    queryFn: () => {
      const params = new URLSearchParams({ slug });
      if (organizationId) params.set('organizationId', organizationId);
      return apiFetch(`/organizations/slug-availability?${params}`, {
        schema: slugAvailabilityResponseSchema,
      });
    },
  });
