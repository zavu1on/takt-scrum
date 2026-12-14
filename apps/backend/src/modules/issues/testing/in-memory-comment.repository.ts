import { CommentRepository } from '../application/ports/comment.repository.js';
import type { Comment } from '../domain/comment.js';

/** Fake of the repository port for unit tests. */
export class InMemoryCommentRepository extends CommentRepository {
  private readonly stored = new Map<string, Comment>();

  save(comment: Comment): Promise<void> {
    this.stored.set(comment.id, comment);
    return Promise.resolve();
  }

  findForUpdate(issueId: string, commentId: string): Promise<Comment | null> {
    const comment = this.stored.get(commentId);
    return Promise.resolve(comment?.issueId === issueId ? comment : null);
  }

  all(): Comment[] {
    return [...this.stored.values()];
  }
}
