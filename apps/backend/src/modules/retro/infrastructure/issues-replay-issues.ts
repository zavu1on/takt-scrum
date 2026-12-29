import { Injectable } from '@nestjs/common';
import { ListStuckIssuesUseCase } from '../../issues/application/use-cases/list-stuck-issues.use-case.js';
import { StaleIssueRule } from '../../issues/domain/stale-issue-rule.js';
import {
  ReplayIssues,
  type ReplayIssuesRequest,
  type ReplayStuckIssues,
} from '../application/ports/replay-issues.js';

/** Reads the issues of a completed sprint through the issues context. */
@Injectable()
export class IssuesReplayIssues extends ReplayIssues {
  readonly quietDays = StaleIssueRule.MAX_QUIET_WORKING_DAYS;

  constructor(private readonly listStuck: ListStuckIssuesUseCase) {
    super();
  }

  stuck(request: ReplayIssuesRequest): Promise<ReplayStuckIssues> {
    return this.listStuck.execute(request);
  }
}
