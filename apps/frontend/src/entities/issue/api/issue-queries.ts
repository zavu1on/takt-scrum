import {
  backlogResponseSchema,
  boardResponseSchema,
  issueDetailSchema,
  issueSearchResponseSchema,
  myIssuesResponseSchema,
} from '@takt/contracts';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiFetch } from '@/shared/api/http';
import type { IssueCard } from '../model/issue-card';

// `z.infer` of the card schema fails with TS2589 because the rich text schema is recursive.
export const issueCardSchema = issueDetailSchema as unknown as z.ZodType;

export const issueKeys = {
  all: (orgId: string) => ['issues', orgId] as const,
  backlog: (orgId: string, key: string) => [...issueKeys.all(orgId), 'backlog', key] as const,
  board: (orgId: string, key: string) => [...issueKeys.all(orgId), 'board', key] as const,
  detail: (orgId: string, projectKey: string, issueKey: string) =>
    [...issueKeys.all(orgId), 'detail', projectKey, issueKey] as const,
  mine: (orgId: string) => [...issueKeys.all(orgId), 'mine'] as const,
  search: (orgId: string, text: string) => [...issueKeys.all(orgId), 'search', text] as const,
};

/** Loads the backlog of a project: a list of sections. */
export const backlogQuery = (orgId: string, key: string) =>
  queryOptions({
    queryKey: issueKeys.backlog(orgId, key),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(key)}/backlog`, {
        schema: backlogResponseSchema,
      }),
  });

/**
 * Loads the board of the active sprint of a project. `sprint` is null without an active sprint.
 * The board is never fresh: the backlog and the members change it, and they are other screens. So
 * it is read again each time it is shown, and their mutations do not have to know about it.
 */
export const boardQuery = (orgId: string, projectKey: string) =>
  queryOptions({
    queryKey: issueKeys.board(orgId, projectKey),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/board`, {
        schema: boardResponseSchema,
      }),
    staleTime: 0,
  });

/**
 * Loads the open issues of the current user in all projects of the organization. The mutations of
 * this user invalidate it, and it is never fresh, because other members change the issues too.
 */
export const myIssuesQuery = (orgId: string) =>
  queryOptions({
    queryKey: issueKeys.mine(orgId),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/my-issues`, { schema: myIssuesResponseSchema }),
    staleTime: 0,
  });

/** Loads the full card of an issue. `issueKey` is a key like `TKT-12`. */
export const issueDetailQuery = (orgId: string, projectKey: string, issueKey: string) =>
  queryOptions({
    queryKey: issueKeys.detail(orgId, projectKey, issueKey),
    queryFn: async (): Promise<IssueCard> => {
      const path = `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}`;
      const card: unknown = await apiFetch(path, { schema: issueCardSchema });
      return card as IssueCard;
    },
  });

/** Searches the issues of the organization by a part of the key or title. The previous results stay while the next ones load. */
export const issueSearchQuery = (orgId: string, text: string) =>
  queryOptions({
    queryKey: issueKeys.search(orgId, text),
    queryFn: () =>
      apiFetch(`/organizations/${orgId}/issues/search?q=${encodeURIComponent(text)}`, {
        schema: issueSearchResponseSchema,
      }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
