import { Injectable } from '@nestjs/common';
import { ListSprintWorkUseCase } from '../../issues/application/use-cases/list-sprint-work.use-case.js';
import { IssueStatuses } from '../../issues/domain/issue-enums.js';
import { StaleIssueRule } from '../../issues/domain/stale-issue-rule.js';
import { type PulseIssuesRequest, PulseIssues } from '../application/ports/pulse-issues.js';
import { type PulseIssue, PulseIssueStatuses } from '../domain/pulse-issue.js';

const STATUSES: Record<IssueStatuses, PulseIssueStatuses> = {
  [IssueStatuses.Backlog]: PulseIssueStatuses.Backlog,
  [IssueStatuses.Todo]: PulseIssueStatuses.Todo,
  [IssueStatuses.InProgress]: PulseIssueStatuses.InProgress,
  [IssueStatuses.Review]: PulseIssueStatuses.Review,
  [IssueStatuses.Done]: PulseIssueStatuses.Done,
};

/** Reads the issues of a sprint through the issues context. */
@Injectable()
export class IssuesPulseIssues extends PulseIssues {
  readonly quietDays = StaleIssueRule.MAX_QUIET_WORKING_DAYS;

  constructor(private readonly listWork: ListSprintWorkUseCase) {
    super();
  }

  async list(request: PulseIssuesRequest): Promise<PulseIssue[]> {
    const issues = await this.listWork.execute(request);
    return issues.map((issue) => ({ ...issue, status: STATUSES[issue.status] }));
  }
}
