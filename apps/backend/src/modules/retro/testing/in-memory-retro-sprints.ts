import { RetroSprints } from '../application/ports/retro-sprints.js';
import type { RetroSprint } from '../domain/retro-sprint.js';

/** Fake of the sprints of projects. */
export class InMemoryRetroSprints extends RetroSprints {
  private readonly sprints: { projectId: string; sprint: RetroSprint }[] = [];

  add(projectId: string, sprint: RetroSprint): void {
    this.sprints.push({ projectId, sprint });
  }

  findByNumber(projectId: string, number: number): Promise<RetroSprint | null> {
    const found = this.sprints.find(
      (entry) => entry.projectId === projectId && entry.sprint.number === number,
    );
    return Promise.resolve(found?.sprint ?? null);
  }
}
