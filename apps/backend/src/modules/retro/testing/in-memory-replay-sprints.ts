import { type ReplaySprint, ReplaySprints } from '../application/ports/replay-sprints.js';

/** Fake of the facts of completed sprints. */
export class InMemoryReplaySprints extends ReplaySprints {
  private readonly sprints = new Map<string, ReplaySprint>();

  add(sprintId: string, sprint: ReplaySprint): void {
    this.sprints.set(sprintId, sprint);
  }

  find(_projectId: string, sprintId: string): Promise<ReplaySprint> {
    const sprint = this.sprints.get(sprintId);
    if (sprint === undefined) return Promise.reject(new Error(`No sprint ${sprintId}`));
    return Promise.resolve(sprint);
  }
}
