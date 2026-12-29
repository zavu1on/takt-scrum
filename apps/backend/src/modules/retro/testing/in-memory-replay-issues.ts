import {
  ReplayIssues,
  type ReplayIssuesRequest,
  type ReplayStuckIssues,
} from '../application/ports/replay-issues.js';

/** Fake of the issues of completed sprints. No issue is stuck until a test sets one. */
export class InMemoryReplayIssues extends ReplayIssues {
  readonly requests: ReplayIssuesRequest[] = [];
  private lists: ReplayStuckIssues = {
    stalled: { total: 0, issues: [] },
    blocked: { total: 0, issues: [] },
  };

  constructor(readonly quietDays: number) {
    super();
  }

  set(lists: ReplayStuckIssues): void {
    this.lists = lists;
  }

  stuck(request: ReplayIssuesRequest): Promise<ReplayStuckIssues> {
    this.requests.push(request);
    return Promise.resolve(this.lists);
  }
}
