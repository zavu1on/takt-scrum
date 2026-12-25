import {
  checkInDigestResponseSchema,
  checkInDraftResponseSchema,
  myCheckInResponseSchema,
  todayCheckInsResponseSchema,
} from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const checkInKeys = {
  all: (orgId: string) => ['check-ins', orgId] as const,
  mine: (orgId: string, projectKey: string, sprintId: string) =>
    [...checkInKeys.all(orgId), 'mine', projectKey, sprintId] as const,
  draft: (orgId: string, projectKey: string, sprintId: string) =>
    [...checkInKeys.all(orgId), 'draft', projectKey, sprintId] as const,
  digest: (orgId: string, projectKey: string, sprintId: string) =>
    [...checkInKeys.all(orgId), 'digest', projectKey, sprintId] as const,
  today: (orgId: string) => [...checkInKeys.all(orgId), 'today'] as const,
};

const sprintCheckInsPath = (orgId: string, projectKey: string, sprintId: string) =>
  `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintId}/check-ins`;

/**
 * Loads today's check-in of the current user and whether it can still be sent. It is never fresh:
 * the day changes, and the user may send the check-in from another tab.
 */
export const myCheckInQuery = (orgId: string, projectKey: string, sprintId: string) =>
  queryOptions({
    queryKey: checkInKeys.mine(orgId, projectKey, sprintId),
    queryFn: () =>
      apiFetch(`${sprintCheckInsPath(orgId, projectKey, sprintId)}/mine`, {
        schema: myCheckInResponseSchema,
      }),
    staleTime: 0,
  });

/**
 * Loads the check-in digest of the team for an active sprint. It is never fresh: the day changes,
 * and others send their check-ins.
 */
export const checkInDigestQuery = (orgId: string, projectKey: string, sprintId: string) =>
  queryOptions({
    queryKey: checkInKeys.digest(orgId, projectKey, sprintId),
    queryFn: () =>
      apiFetch(sprintCheckInsPath(orgId, projectKey, sprintId), {
        schema: checkInDigestResponseSchema,
      }),
    staleTime: 0,
  });

/**
 * Loads the issues that the current user moved on the previous working day. Nothing is cached, so
 * each opening of the form reads them again.
 */
export const checkInDraftQuery = (orgId: string, projectKey: string, sprintId: string) =>
  queryOptions({
    queryKey: checkInKeys.draft(orgId, projectKey, sprintId),
    queryFn: () =>
      apiFetch(`${sprintCheckInsPath(orgId, projectKey, sprintId)}/draft`, {
        schema: checkInDraftResponseSchema,
      }),
    staleTime: 0,
    gcTime: 0,
  });

/**
 * Loads the active sprints where the current user can send a check-in today or has sent it. It is
 * never fresh: the day changes, and the user may send the check-in from another tab.
 */
export const todayCheckInsQuery = (orgId: string) =>
  queryOptions({
    queryKey: checkInKeys.today(orgId),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/check-ins/today`, { schema: todayCheckInsResponseSchema }),
    staleTime: 0,
  });
