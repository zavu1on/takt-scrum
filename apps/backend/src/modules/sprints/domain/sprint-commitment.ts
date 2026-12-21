/** An issue that was in the sprint at the start. */
export interface CommitmentEntry {
  issueId: string;
  pointsAtAdd: number;
  addedAt: Date;
  committed: true;
}

/** The issues and story points a sprint commits to when it starts. */
export class SprintCommitment {
  private constructor(
    readonly points: number,
    readonly entries: readonly CommitmentEntry[],
  ) {}

  /** Takes the snapshot of the sprint issues; an issue without an estimate counts as 0 points. */
  static snapshot(
    issues: readonly { issueId: string; storyPoints: number | null }[],
    at: Date,
  ): SprintCommitment {
    const entries = issues.map(({ issueId, storyPoints }) => ({
      issueId,
      pointsAtAdd: storyPoints ?? 0,
      addedAt: at,
      committed: true as const,
    }));
    return new SprintCommitment(
      entries.reduce((sum, entry) => sum + entry.pointsAtAdd, 0),
      entries,
    );
  }
}
