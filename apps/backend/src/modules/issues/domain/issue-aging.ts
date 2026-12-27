import { IssueAgingLevels } from './issue-enums.js';

/** How long an issue in work has not moved and how strong the board marks it. */
export class IssueAging {
  private constructor(
    readonly days: number,
    readonly level: IssueAgingLevels,
  ) {}

  /**
   * @param days working days without a status change, more than the threshold
   * @param threshold working days that are still allowed; the level grows with the days above it
   */
  static of(days: number, threshold: number): IssueAging {
    const excess = days - threshold;
    if (excess === 1) return new IssueAging(days, IssueAgingLevels.Low);
    if (excess === 2) return new IssueAging(days, IssueAgingLevels.Medium);
    return new IssueAging(days, IssueAgingLevels.High);
  }
}
