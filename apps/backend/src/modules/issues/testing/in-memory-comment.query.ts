import { CommentQuery, type CommentView } from '../application/ports/comment.query.js';
import type { InMemoryCommentRepository } from './in-memory-comment.repository.js';

/** Fake of the read model port for unit tests. It reads what the in-memory repository holds. */
export class InMemoryCommentQuery extends CommentQuery {
  constructor(private readonly repository: InMemoryCommentRepository) {
    super();
  }

  listByIssue(issueId: string): Promise<CommentView[]> {
    const views = this.repository
      .all()
      .filter((comment) => comment.issueId === issueId && comment.deletedAt === null)
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((comment) => ({
        id: comment.id,
        authorId: comment.authorId,
        body: comment.body.doc,
        mentions: comment.mentions,
        createdAt: comment.createdAt,
        editedAt: comment.editedAt,
      }));
    return Promise.resolve(views);
  }
}
