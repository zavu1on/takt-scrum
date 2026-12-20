import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { CommentBody } from '../../domain/comment-body.js';
import type { Comment } from '../../domain/comment.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { CommentNotFoundError, IssueNotFoundError } from '../../domain/issues.errors.js';
import { Clock } from '../ports/clock.js';
import { CommentRepository } from '../ports/comment.repository.js';
import { IssueParticipants } from '../ports/issue-participants.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface EditCommentCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  commentId: string;
  /** The current user. */
  actorId: string;
  /** The rich text document of the request. */
  body: unknown;
}

/** Changes the text of a comment and recalculates its mentions. */
@Injectable()
export class EditCommentUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly comments: CommentRepository,
    private readonly participants: IssueParticipants,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * The comment row is locked, so a parallel deletion cannot be undone by the edit.
   * @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue
   * @throws CommentNotFoundError when the issue has no such comment, or it is deleted
   * @throws CommentNotAuthorError when `actorId` is not the author
   * @throws CommentBodyEmptyError, CommentBodyTooLargeError when the document is not valid
   */
  async execute(command: EditCommentCommand): Promise<Comment> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const body = CommentBody.of(command.body);
    return this.unitOfWork.run(async () => {
      const issueId = await this.issues.findIdByRef(command.projectId, ref);
      if (issueId === null) throw new IssueNotFoundError('The issue is not found in the project');
      const comment = await this.comments.findForUpdate(issueId, command.commentId);
      if (comment === null) throw new CommentNotFoundError('Comment not found');
      const mentions = await this.participants.projectMembersAmong(
        command.organizationId,
        command.projectId,
        body.mentionedUserIds(),
      );
      comment.edit(command.actorId, body, mentions, this.clock.now());
      await this.comments.save(comment);
      return comment;
    });
  }
}
