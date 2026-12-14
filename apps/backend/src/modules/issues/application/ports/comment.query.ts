/** A stored comment as the list shows it, before the author is looked up. */
export interface CommentView {
  id: string;
  authorId: string;
  /** The rich text document. */
  body: unknown;
  mentions: string[];
  createdAt: Date;
  editedAt: Date | null;
}

/** Read model of the comments of an issue. */
export abstract class CommentQuery {
  /** @returns comments that are not deleted, from the oldest to the newest */
  abstract listByIssue(issueId: string): Promise<CommentView[]>;
}
