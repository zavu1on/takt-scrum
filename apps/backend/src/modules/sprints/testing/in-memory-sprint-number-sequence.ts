import { SprintNumberSequence } from '../application/ports/sprint-number-sequence.js';
import type { InMemorySprintRepository } from './in-memory-sprint.repository.js';

/** Fake of the number port: the next number follows the highest stored one. */
export class InMemorySprintNumberSequence extends SprintNumberSequence {
  constructor(private readonly sprints: InMemorySprintRepository) {
    super();
  }

  next(_organizationId: string, projectId: string): Promise<number> {
    return this.peek(projectId);
  }

  peek(projectId: string): Promise<number> {
    return Promise.resolve(this.sprints.highestNumber(projectId) + 1);
  }
}
