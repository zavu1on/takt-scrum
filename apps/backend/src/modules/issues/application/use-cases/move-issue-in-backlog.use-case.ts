import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import {
  AnchorIssueNotFoundError,
  IssueCannotFollowItselfError,
  IssueNotFoundError,
} from '../../domain/issues.errors.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface MoveIssueInBacklogCommand {
  organizationId: string;
  projectId: string;
  issueId: string;
  /** The issue to put this one right after; `null` puts it at the top of the backlog. */
  afterIssueId: string | null;
}

/** Puts an issue right after another one in the backlog, changing only the rank of that issue. */
@Injectable()
export class MoveIssueInBacklogUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * The project lock is taken first, the same one that creating an issue takes. Moves and
   * creations of the project then run one after another and read the ranks of the previous one.
   * @throws IssueCannotFollowItselfError when the anchor is the issue itself
   * @throws IssueNotFoundError when the issue is not in the project
   * @throws AnchorIssueNotFoundError when the anchor is not in the project
   */
  async execute(command: MoveIssueInBacklogCommand): Promise<void> {
    if (command.afterIssueId === command.issueId) {
      throw new IssueCannotFollowItselfError('An issue cannot be put after itself');
    }
    await this.unitOfWork.run(async () => {
      await this.issues.lockBacklog(command.projectId);
      const issue = await this.issues.findInProject(command.projectId, command.issueId);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      let lower: BacklogRank | null = null;
      if (command.afterIssueId !== null) {
        const anchor = await this.issues.findInProject(command.projectId, command.afterIssueId);
        if (anchor === null) {
          throw new AnchorIssueNotFoundError('The anchor issue is not found in the project');
        }
        lower = anchor.rank;
      }
      const upper = await this.issues.nextBacklogRank(command.projectId, lower, issue.id);

      const isAfterLower = lower === null || issue.rank.compareTo(lower) > 0;
      const isBeforeUpper = upper === null || issue.rank.compareTo(upper) < 0;
      if (isAfterLower && isBeforeUpper) return;

      issue.moveTo(BacklogRank.between(lower, upper));
      await this.issues.updateRank(issue);
    });
  }
}
