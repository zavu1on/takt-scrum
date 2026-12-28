/** How many of the latest completed sprints the planning velocity covers. */
export const VELOCITY_SPRINT_COUNT = 3;

/** How many of the latest completed sprints the velocity report covers. */
export const REPORT_SPRINT_COUNT = 6;

/** The average of the completed story points over a number of sprints. */
export class Velocity {
  private constructor(
    /** Not rounded; null when there are no sprints. */
    readonly average: number | null,
    readonly sprintCount: number,
  ) {}

  /**
   * @param completedPoints points of each sprint; `null` means the sprint finished with none and counts as 0
   */
  static of(completedPoints: readonly (number | null)[]): Velocity {
    const sprintCount = completedPoints.length;
    if (sprintCount === 0) {
      return new Velocity(null, 0);
    }
    const total = completedPoints.reduce<number>((sum, points) => sum + (points ?? 0), 0);
    return new Velocity(total / sprintCount, sprintCount);
  }
}
