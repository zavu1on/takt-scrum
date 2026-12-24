import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { CommentNotFoundError, IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { CommentRepository } from '../ports/comment.repository.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface DeleteCommentCommand {
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  commentId: string;
  /** The current user. */
  actorId: string;
}

/** Deletes a comment of its author. The row stays with `deleted_at`. */
@Injectable()
export class DeleteCommentUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly comments: CommentRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue
   * @throws CommentNotFoundError when the issue has no such comment, or it is already deleted
   * @throws CommentNotAuthorError when `actorId` is not the author
   */
  async execute(command: DeleteCommentCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    await this.unitOfWork.run(async () => {
      const issueId = await this.issues.findIdByRef(command.projectId, ref);
      if (issueId === null) throw new IssueNotFoundError('The issue is not found in the project');
      const comment = await this.comments.findForUpdate(issueId, command.commentId);
      if (comment === null) throw new CommentNotFoundError('Comment not found');
      const occurredAt = this.clock.now();
      comment.delete(command.actorId, occurredAt);
      await this.comments.save(comment);
      await this.actions.notify({
        kind: 'commentDeleted',
        organizationId: comment.organizationId,
        projectId: command.projectId,
        issueId,
        commentId: comment.id,
        actorUserId: command.actorId,
        occurredAt,
      });
    });
  }
}
