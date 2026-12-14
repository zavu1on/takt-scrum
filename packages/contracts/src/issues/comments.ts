import { z } from 'zod';
import { issueUserSchema } from './issues.js';
import { commentDocSchema } from './rich-text.js';

/** Comment author. `formerMember` is true when the author left the organization. */
export const commentAuthorSchema = issueUserSchema.extend({ formerMember: z.boolean() });
export type CommentAuthor = z.infer<typeof commentAuthorSchema>;

export const commentSchema = z.object({
  id: z.uuid(),
  body: commentDocSchema,
  author: commentAuthorSchema.nullable(),
  mentionedUserIds: z.array(z.string()),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
});
export type Comment = z.infer<typeof commentSchema>;

export const commentsResponseSchema = z.array(commentSchema);
export type CommentsResponse = z.infer<typeof commentsResponseSchema>;

export const createCommentRequestSchema = z.strictObject({ body: commentDocSchema });
export type CreateCommentRequest = z.infer<typeof createCommentRequestSchema>;

export const updateCommentRequestSchema = z.strictObject({ body: commentDocSchema });
export type UpdateCommentRequest = z.infer<typeof updateCommentRequestSchema>;
