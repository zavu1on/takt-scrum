import { SprintNotPlannedError } from './issues.errors.js';

/** The sprint of an issue as the move rule sees it; the status is a plain string in this context. */
export interface SprintRef {
  id: string;
  status: string;
}

/**
 * The scope of an active sprint is closed: an issue cannot enter it, leave it or change sprints
 * from it. Reordering inside the same active sprint is allowed.
 * @param move the current sprint and the target sprint of the issue; `null` is the backlog
 * @throws SprintNotPlannedError when the move touches a sprint that is not planned
 */
export function assertSprintMoveAllowed(move: {
  from: SprintRef | null;
  to: SprintRef | null;
}): void {
  const { from, to } = move;
  const sameActiveSprint =
    from !== null && to !== null && from.id === to.id && from.status === 'active';
  if (sameActiveSprint) return;
  if (to !== null && to.status !== 'planned') {
    throw new SprintNotPlannedError('Only a planned sprint accepts issues');
  }
  if (from !== null && from.status === 'active') {
    throw new SprintNotPlannedError('Issues cannot leave an active sprint');
  }
}
