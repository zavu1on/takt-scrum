/** How many of the latest completed sprints the average velocity covers. */
export const VELOCITY_SPRINT_COUNT = 3;

/**
 * Averages the completed story points of sprints.
 * @param completedPoints points of each sprint; `null` means the sprint finished with none and counts as 0
 * @returns the average without rounding, or null when there are no sprints
 */
export function averageVelocity(completedPoints: readonly (number | null)[]): number | null {
  if (completedPoints.length === 0) {
    return null;
  }
  const total = completedPoints.reduce<number>((sum, points) => sum + (points ?? 0), 0);
  return total / completedPoints.length;
}
