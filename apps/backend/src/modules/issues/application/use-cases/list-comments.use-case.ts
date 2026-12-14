import { Injectable } from '@nestjs/common';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { CommentQuery } from '../ports/comment.query.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { type CommentCard, CommentCards } from './comment-cards.js';

export interface ListCommentsCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
}

/** Lists the comments of an issue that are not deleted, from the oldest to the newest. */
@Injectable()
export class ListCommentsUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly comments: CommentQuery,
    private readonly cards: CommentCards,
  ) {}

  /** @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue */
  async execute(command: ListCommentsCommand): Promise<CommentCard[]> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const issueId = await this.issues.findIdByRef(command.projectId, ref);
    if (issueId === null) throw new IssueNotFoundError('The issue is not found in the project');
    const views = await this.comments.listByIssue(issueId);
    return this.cards.build(command.organizationId, views);
  }
}
