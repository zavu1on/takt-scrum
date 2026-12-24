/** An issue of a sprint as the completion counts it. */
export interface CompletionIssue {
  issueId: string;
  storyPoints: number | null;
  done: boolean;
}

/** The result of a sprint: the points of the done issues and which issues are done or still open. */
export class SprintCompletion {
  private constructor(
    readonly points: number,
    readonly doneIssueIds: readonly string[],
    readonly openIssueIds: readonly string[],
  ) {}

  static of(issues: readonly CompletionIssue[]): SprintCompletion {
    const done = issues.filter((issue) => issue.done);
    return new SprintCompletion(
      done.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0),
      done.map((issue) => issue.issueId),
      issues.filter((issue) => !issue.done).map((issue) => issue.issueId),
    );
  }
}
