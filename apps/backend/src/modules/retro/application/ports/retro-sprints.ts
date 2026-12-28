import type { RetroSprint } from '../../domain/retro-sprint.js';

/** Reads sprints through the sprints context. */
export abstract class RetroSprints {
  /** @returns the sprint of the project with the number, or null when the project has none */
  abstract findByNumber(projectId: string, number: number): Promise<RetroSprint | null>;
}
