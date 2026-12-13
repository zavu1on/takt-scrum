import { membersResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const memberKeys = {
  all: ['members'] as const,
  list: (organizationId: string) => [...memberKeys.all, organizationId] as const,
};

/** Loads the active members of an organization. */
export const membersQuery = (organizationId: string) =>
  queryOptions({
    queryKey: memberKeys.list(organizationId),
    queryFn: () =>
      apiFetch(`/organizations/${organizationId}/members`, { schema: membersResponseSchema }),
  });
