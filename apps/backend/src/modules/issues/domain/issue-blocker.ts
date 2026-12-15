import type { BlockReason } from './block-reason.js';

/** Why an issue is blocked, and the issue that blocks it, if any. */
export class IssueBlocker {
  private constructor(
    readonly reason: BlockReason,
    readonly blockingIssueId: string | null,
  ) {}

  static of(reason: BlockReason, blockingIssueId: string | null): IssueBlocker {
    return new IssueBlocker(reason, blockingIssueId);
  }

  equals(other: IssueBlocker): boolean {
    return this.reason.equals(other.reason) && this.blockingIssueId === other.blockingIssueId;
  }
}
