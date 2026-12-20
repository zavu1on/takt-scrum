import { Injectable } from '@nestjs/common';
import type { CommentView } from '../ports/comment.query.js';
import { IssueParticipants } from '../ports/issue-participants.js';
import { type IssueUser, IssueUserDirectory } from '../ports/issue-user-directory.js';

/** The author of a comment as the list shows them. */
export interface CommentAuthor extends IssueUser {
  /** `true` when the author is no longer an active member of the organization. */
  formerMember: boolean;
}

/** A comment with its author resolved. */
export interface CommentCard extends CommentView {
  /** `null` when the author deleted the account. */
  author: CommentAuthor | null;
}

/** Adds the authors to comments. The list and the answer to a new comment share it. */
@Injectable()
export class CommentCards {
  constructor(
    private readonly users: IssueUserDirectory,
    private readonly participants: IssueParticipants,
  ) {}

  async build(organizationId: string, views: readonly CommentView[]): Promise<CommentCard[]> {
    const authorIds = [...new Set(views.map((view) => view.authorId))];
    if (authorIds.length === 0) return [];
    const [found, active] = await Promise.all([
      this.users.findByIds(authorIds),
      this.participants.activeMembersAmong(organizationId, authorIds),
    ]);
    const byId = new Map(found.map((user) => [user.userId, user]));
    const activeIds = new Set(active);
    return views.map((view) => {
      const user = byId.get(view.authorId);
      return {
        ...view,
        author: user === undefined ? null : { ...user, formerMember: !activeIds.has(user.userId) },
      };
    });
  }
}
