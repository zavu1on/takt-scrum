import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import { IssueRefById } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface CarryOverIssuesCommand {
  projectId: string;
  /** The issues in the order they keep among themselves. */
  issueIds: readonly string[];
  /** The planned sprint that takes the issues; `null` puts them in the backlog. */
  sprintId: string | null;
}

/**
 * Puts a group of issues at the top of the backlog or of a sprint. Their status stays, and no
 * history entry is written.
 */
@Injectable()
export class CarryOverIssuesUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /** @throws IssueNotFoundError when an issue is not in the project */
  async execute(command: CarryOverIssuesCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // The new ranks depend on the least one, so other rank changes of the project must wait.
      await this.issues.lockBacklog(command.projectId);
      // A rank below all ranks of the project is at the top of every section.
      const first = await this.issues.firstBacklogRank(command.projectId);
      const ranks = BacklogRank.before(first, command.issueIds.length);
      for (const [index, issueId] of command.issueIds.entries()) {
        const issue = await this.issues.findByRefForUpdate(
          command.projectId,
          new IssueRefById(issueId),
        );
        if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');
        issue.placeIn(command.sprintId, ranks[index]!);
        await this.issues.updatePlacement(issue);
      }
    });
  }
}
