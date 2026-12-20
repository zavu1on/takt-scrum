/** The velocity as the interface shows it: a whole number of story points. */
export function displayVelocity(velocity: number | null): number | null {
  return velocity === null ? null : Math.round(velocity);
}

/**
 * Tells if the points of a sprint reach 120% of the velocity. A zero velocity and an empty sprint
 * give no warning.
 */
export function isSprintOverloaded(points: number, velocity: number | null): boolean {
  return velocity !== null && points > 0 && points >= velocity * 1.2;
}
