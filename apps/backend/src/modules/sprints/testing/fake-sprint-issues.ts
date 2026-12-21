import type { SprintIssuesSource, SprintIssueView } from '../application/sprint-issues-gateway.js';

/** Fake of the issues source that serves the same issues for every sprint and counts the locks. */
export class FakeSprintIssues implements SprintIssuesSource {
  lockCalls = 0;
  /** Calls of the source in order, for tests that check the order of steps. */
  readonly calls: string[] = [];

  constructor(private issues: SprintIssueView[] = []) {}

  lockBacklog(): Promise<void> {
    this.lockCalls += 1;
    this.calls.push('lockBacklog');
    return Promise.resolve();
  }

  listIssues(): Promise<SprintIssueView[]> {
    this.calls.push('listIssues');
    return Promise.resolve(this.issues);
  }
}
