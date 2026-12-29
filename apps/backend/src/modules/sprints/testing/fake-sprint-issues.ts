import type {
  SprintIssueRef,
  SprintIssuesSource,
  SprintIssueStatusHistory,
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

  /** The groups that `carryOver` moved. */
  readonly carriedOver: {
    projectId: string;
    issueIds: readonly string[];
    sprintId: string | null;
  }[] = [];

  /** An issue without `done` is not done. */
  constructor(private issues: (Omit<SprintIssueView, 'done'> & { done?: boolean })[] = []) {}

  carryOver(
    projectId: string,
    issueIds: readonly string[],
    sprintId: string | null,
  ): Promise<void> {
    this.calls.push('carryOver');
    this.carriedOver.push({ projectId, issueIds, sprintId });
    return Promise.resolve();
  }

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

  private readonly histories = new Map<string, SprintIssueStatusHistory>();

  /** Test helper: the status history of an issue; without it an issue is not done. */
  historyOf(history: SprintIssueStatusHistory): void {
    this.histories.set(history.issueId, history);
  }

  statusHistories(
    _projectId: string,
    issueIds: readonly string[],
  ): Promise<SprintIssueStatusHistory[]> {
    this.calls.push('statusHistories');
    return Promise.resolve(
      issueIds.map((id) => this.histories.get(id) ?? { issueId: id, done: false, changes: [] }),
    );
  }

  lockBacklog(): Promise<void> {
    this.lockCalls += 1;
    this.calls.push('lockBacklog');
    return Promise.resolve();
  }

  listIssues(): Promise<SprintIssueView[]> {
    this.calls.push('listIssues');
    return Promise.resolve(this.issues.map((issue) => ({ ...issue, done: issue.done ?? false })));
  }
}
