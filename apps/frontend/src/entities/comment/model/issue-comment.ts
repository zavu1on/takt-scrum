import type { CommentAuthor } from '@takt/contracts';
import type { JSONContent } from '@tiptap/react';

/**
 * A comment as the frontend handles it, the same shape as `Comment` of the contracts. It is
 * written out because the type inferred from `commentDocSchema` is recursive, and TypeScript
 * fails on it with TS2589 inside the TanStack Query generics. The body is a plain Tiptap JSON here.
 */
export interface IssueComment {
  id: string;
  body: JSONContent;
  /** `null` when the author deleted the account. */
  author: CommentAuthor | null;
  mentionedUserIds: string[];
  createdAt: string;
  /** `null` when the comment was never edited. */
  editedAt: string | null;
}
