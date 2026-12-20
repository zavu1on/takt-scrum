import type { CommentBody } from './comment-body.js';
import { CommentNotAuthorError, CommentNotFoundError } from './issues.errors.js';

export interface CommentState {
  id: string;
  organizationId: string;
  issueId: string;
  authorId: string;
  body: CommentBody;
  mentions: string[];
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
}

export type CreateCommentInput = Omit<CommentState, 'createdAt' | 'editedAt' | 'deletedAt'> & {
  now: Date;
};

/** A comment of an issue. Only its author can edit or delete it. */
export class Comment {
  private constructor(private state: CommentState) {}

  static create(input: CreateCommentInput): Comment {
    const { now, ...rest } = input;
    return new Comment({ ...rest, createdAt: now, editedAt: null, deletedAt: null });
  }

  /** Wraps stored state without checks. */
  static restore(state: CommentState): Comment {
    return new Comment({ ...state });
  }

  get id(): string {
    return this.state.id;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get issueId(): string {
    return this.state.issueId;
  }
  get authorId(): string {
    return this.state.authorId;
  }
  get body(): CommentBody {
    return this.state.body;
  }
  get mentions(): string[] {
    return [...this.state.mentions];
  }
  get createdAt(): Date {
    return this.state.createdAt;
  }
  get editedAt(): Date | null {
    return this.state.editedAt;
  }
  get deletedAt(): Date | null {
    return this.state.deletedAt;
  }

  /**
   * @param mentions ids of the mentioned users who are members of the project
   * @throws CommentNotFoundError when the comment is deleted
   * @throws CommentNotAuthorError when `actorId` is not the author
   */
  edit(actorId: string, body: CommentBody, mentions: string[], now: Date): void {
    this.assertEditableBy(actorId);
    this.state = { ...this.state, body, mentions: [...mentions], editedAt: now };
  }

  /**
   * @throws CommentNotFoundError when the comment is already deleted
   * @throws CommentNotAuthorError when `actorId` is not the author
   */
  delete(actorId: string, now: Date): void {
    this.assertEditableBy(actorId);
    this.state = { ...this.state, deletedAt: now };
  }

  // A deleted comment is reported as missing before the author check, so it leaks nothing.
  private assertEditableBy(actorId: string): void {
    if (this.state.deletedAt !== null) throw new CommentNotFoundError('Comment not found');
    if (this.state.authorId !== actorId) {
      throw new CommentNotAuthorError('Only the author can change the comment');
    }
  }
}
