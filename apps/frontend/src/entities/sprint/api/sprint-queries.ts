import {
  activeSprintsResponseSchema,
  sprintDefaultsResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
  sprintBurndownResponseSchema,
  startedSprintsResponseSchema,
  velocityReportResponseSchema,
} from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const sprintKeys = {
  all: (orgId: string) => ['sprints', orgId] as const,
  defaults: (orgId: string, projectKey: string) =>
    [...sprintKeys.all(orgId), 'defaults', projectKey] as const,
  overview: (orgId: string, projectKey: string, sprintNumber: string) =>
    [...sprintKeys.all(orgId), 'overview', projectKey, sprintNumber] as const,
  active: (orgId: string) => [...sprintKeys.all(orgId), 'active'] as const,
  history: (orgId: string, projectKey: string) =>
    [...sprintKeys.all(orgId), 'history', projectKey] as const,
  started: (orgId: string, projectKey: string) =>
    [...sprintKeys.all(orgId), 'started', projectKey] as const,
  velocity: (orgId: string, projectKey: string) =>
    [...sprintKeys.all(orgId), 'velocity', projectKey] as const,
  burndown: (orgId: string, projectKey: string, sprintNumber: number) =>
    [...sprintKeys.all(orgId), 'burndown', projectKey, sprintNumber] as const,
};

/** Loads the number and the dates that the dialog of a new sprint starts with. */
export const sprintDefaultsQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: sprintKeys.defaults(orgId, projectKey),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/defaults`,
        { schema: sprintDefaultsResponseSchema },
      ),
  });

/**
 * Loads everything the page of one sprint shows. It is never fresh: issue mutations change it, and
 * they do not know about its key.
 * @param sprintNumber The number as it stands in the address. The server rejects a malformed one.
 */
export const sprintOverviewQuery = (orgId: string, projectKey: string, sprintNumber: string) =>
  queryOptions({
    queryKey: sprintKeys.overview(orgId, projectKey, sprintNumber),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/${encodeURIComponent(sprintNumber)}`,
        { schema: sprintOverviewResponseSchema },
      ),
    staleTime: 0,
  });

/**
 * Loads the completed sprints of the project. It is never fresh: another member may have completed
 * a sprint.
 */
export const sprintHistoryQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: sprintKeys.history(orgId, projectKey),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints`, {
        schema: sprintHistoryResponseSchema,
      }),
    staleTime: 0,
  });

/**
 * Loads the active sprints of all projects of the organization with their progress. The mutations of
 * this user invalidate it, and it is never fresh, because other members change the data too.
 */
export const activeSprintsQuery = (orgId: string) =>
  queryOptions({
    queryKey: sprintKeys.active(orgId),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/active-sprints`, { schema: activeSprintsResponseSchema }),
    staleTime: 0,
  });

/**
 * Loads the started sprints of the project, the active one first. It is never fresh: another member
 * may have started or completed a sprint.
 */
export const startedSprintsQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: sprintKeys.started(orgId, projectKey),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/started`,
        {
          schema: startedSprintsResponseSchema,
        },
      ),
    staleTime: 0,
  });

/**
 * Loads the burndown of a started sprint. It is never fresh: issues change it, and their mutations do
 * not know about its key.
 */
export const sprintBurndownQuery = (orgId: string, projectKey: string, sprintNumber: number) =>
  queryOptions({
    queryKey: sprintKeys.burndown(orgId, projectKey, sprintNumber),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/${sprintNumber}/burndown`,
        { schema: sprintBurndownResponseSchema },
      ),
    staleTime: 0,
  });

/**
 * Loads the velocity report of the project. It is never fresh: another member may have completed a
 * sprint.
 */
export const velocityReportQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: sprintKeys.velocity(orgId, projectKey),
    queryFn: () =>
      apiFetch(
        `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/velocity`,
        { schema: velocityReportResponseSchema },
      ),
    staleTime: 0,
  });
