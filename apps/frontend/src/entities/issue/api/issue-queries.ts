import { backlogResponseSchema, issueDetailSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiFetch } from '@/shared/api/http';
import type { IssueCard } from '../model/issue-card';

// `z.infer` of the card schema fails with TS2589 because the rich text schema is recursive.
export const issueCardSchema = issueDetailSchema as unknown as z.ZodType;

export const issueKeys = {
  all: (orgId: string) => ['issues', orgId] as const,
  backlog: (orgId: string, key: string) => [...issueKeys.all(orgId), 'backlog', key] as const,
  detail: (orgId: string, projectKey: string, issueKey: string) =>
    [...issueKeys.all(orgId), 'detail', projectKey, issueKey] as const,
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
