import type { RetroSprint } from '../../domain/retro-sprint.js';
import { RetroSprintNotFoundError } from '../../domain/retro.errors.js';
import type { RetroSprints } from '../ports/retro-sprints.js';

/**
 * The first step of every retro action. A completed sprint never changes its status, so the check
 * needs no lock.
 * @throws RetroSprintNotFoundError when the project has no sprint with the number
 * @throws RetroSprintNotCompletedError when the sprint is planned or active
 */
export async function findCompletedSprint(
  sprints: RetroSprints,
  projectId: string,
  number: number,
): Promise<RetroSprint> {
  const sprint = await sprints.findByNumber(projectId, number);
  if (sprint === null) throw new RetroSprintNotFoundError(`Sprint not found: ${number}`);
  sprint.assertCompleted();
  return sprint;
}
