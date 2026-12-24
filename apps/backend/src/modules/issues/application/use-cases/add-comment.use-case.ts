import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { CommentBody } from '../../domain/comment-body.js';
import { Comment } from '../../domain/comment.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { CommentRepository } from '../ports/comment.repository.js';
import { IssueParticipants } from '../ports/issue-participants.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface AddCommentCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  /** The current user. */
  authorId: string;
  /** The rich text document of the request. */
  body: unknown;
}

/** Adds a comment to an issue of a project. */
@Injectable()
export class AddCommentUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly comments: CommentRepository,
    private readonly participants: IssueParticipants,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * Mention nodes of users who are not members of the project stay in the text, but only members
   * reach `mentions`.
   *
   * Locks the project row `FOR SHARE` (with the check of the mentions) and then the issue row
   * `FOR SHARE`, so a comment waits for a running deletion of the issue and then fails.
   * @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue
   * @throws CommentBodyEmptyError, CommentBodyTooLargeError when the document is not valid
   */
  async execute(command: AddCommentCommand): Promise<Comment> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const body = CommentBody.of(command.body);
    return this.unitOfWork.run(async () => {
      const issueId = await this.issues.findIdByRef(command.projectId, ref);
      if (issueId === null) throw new IssueNotFoundError('The issue is not found in the project');
      const mentions = await this.participants.projectMembersAmong(
        command.organizationId,
        command.projectId,
        body.mentionedUserIds(),
      );
      const issue = await this.issues.findAssigneeForShare(command.projectId, issueId);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');
      const comment = Comment.create({
        id: newId(),
        organizationId: command.organizationId,
        issueId,
        authorId: command.authorId,
        body,
        mentions,
        now: this.clock.now(),
      });
      await this.comments.save(comment);
      await this.actions.notify({
        kind: 'commentAdded',
        organizationId: command.organizationId,
        projectId: command.projectId,
        issueId,
        actorUserId: command.authorId,
        occurredAt: comment.createdAt,
        commentId: comment.id,
        assigneeId: issue.assigneeId,
        mentionedUserIds: mentions,
      });
      return comment;
    });
  }
}
