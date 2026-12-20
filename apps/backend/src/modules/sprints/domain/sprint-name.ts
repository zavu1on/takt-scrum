import { InvalidSprintNameError } from './sprints.errors.js';

const NAME_MAX = 64;

/** Name of a sprint: trimmed, 1 to 64 characters. */
export class SprintName {
  private constructor(readonly value: string) {}

  /** @throws InvalidSprintNameError when the trimmed name is empty or too long */
  static of(raw: string): SprintName {
    const value = raw.trim();
    if (value.length < 1 || value.length > NAME_MAX) {
      throw new InvalidSprintNameError('Sprint name must be 1 to 64 characters');
    }
    return new SprintName(value);
  }

  /** Wraps a stored name without checks. */
  static restore(value: string): SprintName {
    return new SprintName(value);
  }
}
