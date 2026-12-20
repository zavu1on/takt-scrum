import { type Comment as CommentBody, commentSchema } from '@takt/contracts';
import type { CommentCard } from '../application/use-cases/comment-cards.js';

/** Builds the body of a comment for the list and for the answer to a new comment. */
export function toCommentBody(card: CommentCard): CommentBody {
  return commentSchema.parse({
    id: card.id,
    body: card.body,
    author: card.author,
    mentionedUserIds: card.mentions,
    createdAt: card.createdAt.toISOString(),
    editedAt: card.editedAt?.toISOString() ?? null,
  });
}
