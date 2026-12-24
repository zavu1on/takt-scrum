/** An issue of a sprint as the progress counts it. */
export interface ProgressIssue {
  storyPoints: number | null;
  done: boolean;
}

/** How far the issues that are in a sprint now have got. An issue without an estimate adds 0 points. */
export class SprintProgress {
  private constructor(
    readonly issues: number,
    readonly doneIssues: number,
    readonly points: number,
    readonly donePoints: number,
    readonly unestimatedIssues: number,
  ) {}

  static of(issues: readonly ProgressIssue[]): SprintProgress {
    const done = issues.filter((issue) => issue.done);
    return new SprintProgress(
      issues.length,
      done.length,
      sumPoints(issues),
      sumPoints(done),
      issues.filter((issue) => issue.storyPoints === null).length,
    );
  }
}

function sumPoints(issues: readonly ProgressIssue[]): number {
  return issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
}
