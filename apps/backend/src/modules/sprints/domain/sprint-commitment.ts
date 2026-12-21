/** An issue that was in the sprint at the start. */
export interface CommitmentEntry {
  issueId: string;
  /** The estimate at the start, or null when the issue had none. */
  pointsAtAdd: number | null;
  addedAt: Date;
  committed: true;
}

/** The issues and story points a sprint commits to when it starts. */
export class SprintCommitment {
  private constructor(
    readonly points: number,
    readonly entries: readonly CommitmentEntry[],
  ) {}

  /** Takes the snapshot of the sprint issues; an issue without an estimate keeps a null estimate and counts as 0 points in the sum. */
  static snapshot(
    issues: readonly { issueId: string; storyPoints: number | null }[],
    at: Date,
  ): SprintCommitment {
    const entries = issues.map(({ issueId, storyPoints }) => ({
      issueId,
      pointsAtAdd: storyPoints,
      addedAt: at,
      committed: true as const,
    }));
    return new SprintCommitment(
      entries.reduce((sum, entry) => sum + (entry.pointsAtAdd ?? 0), 0),
      entries,
    );
  }
}
