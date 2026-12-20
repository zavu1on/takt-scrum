import type { Comment } from '../../domain/comment.js';

/** Storage of comments. */
export abstract class CommentRepository {
  /** Inserts a new comment, or writes the body, mentions and times of a stored one. */
  abstract save(comment: Comment): Promise<void>;

  /**
   * Finds a comment of the issue, deleted or not, and locks its row until the end of the transaction.
   * @returns the comment, or `null` when this issue has no comment with this id
   */
  abstract findForUpdate(issueId: string, commentId: string): Promise<Comment | null>;
}
