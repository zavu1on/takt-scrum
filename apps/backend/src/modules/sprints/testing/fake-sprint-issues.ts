import type {
  SprintIssueRef,
  SprintIssuesSource,
  SprintIssueView,
} from '../application/sprint-issues-gateway.js';
import type { ProgressIssue } from '../domain/sprint-progress.js';

/** Fake of the issues source that serves the same issues for every sprint and counts the locks. */
export class FakeSprintIssues implements SprintIssuesSource {
  lockCalls = 0;
  /** Calls of the source in order, for tests that check the order of steps. */
  readonly calls: string[] = [];

  private readonly progress = new Map<string, ProgressIssue[]>();

  private readonly refs = new Map<string, SprintIssueRef>();

  constructor(private issues: SprintIssueView[] = []) {}

  /** Test helper: the issues that are in the sprint now. */
  progressOf(sprintId: string, issues: ProgressIssue[]): void {
    this.progress.set(sprintId, issues);
  }

  progressIssues(_projectId: string, sprintId: string): Promise<ProgressIssue[]> {
    return Promise.resolve(this.progress.get(sprintId) ?? []);
  }

  /** Test helper: an issue that the scope log can name. */
  refOf(ref: SprintIssueRef): void {
    this.refs.set(ref.id, ref);
  }

  issueRefs(_projectId: string, issueIds: readonly string[]): Promise<SprintIssueRef[]> {
    return Promise.resolve(issueIds.flatMap((id) => this.refs.get(id) ?? []));
  }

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
