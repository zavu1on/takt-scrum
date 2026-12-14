import {
  commentSchema as contractCommentSchema,
  commentsResponseSchema as contractSchema,
} from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiFetch } from '@/shared/api/http';
import type { IssueComment } from '../model/issue-comment';

// `z.infer` of the comment schema fails with TS2589 because the rich text schema is recursive.
export const commentsResponseSchema = contractSchema as unknown as z.ZodType;

export const commentSchema = contractCommentSchema as unknown as z.ZodType;

export const commentKeys = {
  all: (orgId: string) => ['comments', orgId] as const,
  list: (orgId: string, projectKey: string, issueKey: string) =>
    [...commentKeys.all(orgId), 'list', projectKey, issueKey] as const,
};

/** The address of the comments of an issue, or of one comment when `commentId` is given. */
export function commentsPath(
  orgId: string,
  projectKey: string,
  issueKey: string,
  commentId?: string,
) {
  const base = `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}/comments`;
  return commentId ? `${base}/${commentId}` : base;
}

/** Loads the comments of an issue, the oldest first. `issueKey` is a key like `TKT-12`. */
export const issueCommentsQuery = (orgId: string, projectKey: string, issueKey: string) =>
  queryOptions({
    queryKey: commentKeys.list(orgId, projectKey, issueKey),
    queryFn: async (): Promise<IssueComment[]> => {
      const comments: unknown = await apiFetch(commentsPath(orgId, projectKey, issueKey), {
        schema: commentsResponseSchema,
      });
      return comments as IssueComment[];
    },
  });
