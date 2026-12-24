import { SprintNotPlannedError } from './issues.errors.js';

/** The sprint of an issue as the move rule sees it; the status is a plain string in this context. */
export interface SprintRef {
  id: string;
  name: string;
  status: string;
}

/** A move of an issue between the backlog and sprints; `null` is the backlog. */
export class SprintMove {
  private constructor(
    private readonly from: SprintRef | null,
    private readonly to: SprintRef | null,
  ) {}

  static between(from: SprintRef | null, to: SprintRef | null): SprintMove {
    return new SprintMove(from, to);
  }

  /**
   * A completed sprint takes no issues. Moves into and out of an active sprint are allowed.
   * @throws SprintNotPlannedError when the target sprint is completed
   */
  assertAllowed(): void {
    if (this.to !== null && this.to.status === 'completed') {
      throw new SprintNotPlannedError('A completed sprint does not accept issues');
    }
  }

  /** @returns the current sprint when the issue leaves it and it is active, otherwise `null` */
  leftActiveSprint(): SprintRef | null {
    const { from, to } = this;
    if (from === null || from.status !== 'active') return null;
    return to !== null && to.id === from.id ? null : from;
  }

  /** @returns the target sprint when the issue enters it and it is active, otherwise `null` */
  enteredActiveSprint(): SprintRef | null {
    const { from, to } = this;
    if (to === null || to.status !== 'active') return null;
    return from !== null && from.id === to.id ? null : to;
  }
}
