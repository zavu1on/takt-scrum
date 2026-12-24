import { Injectable } from '@nestjs/common';
import { BlockSprintIssuesUseCase } from '../../issues/application/use-cases/block-sprint-issues.use-case.js';
import { FindIssueRefsUseCase } from '../../issues/application/use-cases/find-issue-refs.use-case.js';
import { LockBacklogUseCase } from '../../issues/application/use-cases/lock-backlog.use-case.js';
import { SprintIssuesUnavailableError } from '../../issues/domain/issues.errors.js';
import {
  CheckInIssues,
  type LinkedIssueRef,
  type LinkedIssueRefsCriteria,
  type LinkedIssuesBlock,
  type LinkedIssuesProject,
} from '../application/ports/check-in-issues.js';
import { CheckInIssuesUnavailableError } from '../domain/check-ins.errors.js';

/** Works with the linked issues through the issues context. */
@Injectable()
export class IssuesCheckInIssues extends CheckInIssues {
  constructor(
    private readonly lockBacklog: LockBacklogUseCase,
    private readonly blockIssues: BlockSprintIssuesUseCase,
    private readonly findRefs: FindIssueRefsUseCase,
  ) {
    super();
  }

  hold(project: LinkedIssuesProject): Promise<void> {
    return this.lockBacklog.execute(project);
  }

  async block(block: LinkedIssuesBlock): Promise<void> {
    try {
      await this.blockIssues.execute(block);
    } catch (error) {
      if (error instanceof SprintIssuesUnavailableError) {
        throw new CheckInIssuesUnavailableError(error.issueIds);
      }
      throw error;
    }
  }

  async refs({
    organizationId,
    projectKey,
    issueIds,
  }: LinkedIssueRefsCriteria): Promise<LinkedIssueRef[]> {
    if (issueIds.length === 0) return [];
    const found = await this.findRefs.execute({ organizationId, issueIds });
    const byId = new Map(found.map((issue) => [issue.id, issue]));
    return issueIds.flatMap((id) => {
      const issue = byId.get(id);
      if (issue === undefined) return [];
      return [{ id, key: `${projectKey}-${issue.number}`, title: issue.title }];
    });
  }
}
