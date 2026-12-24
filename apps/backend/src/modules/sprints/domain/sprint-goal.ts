import { InvalidSprintGoalError } from './sprints.errors.js';

const GOAL_MAX = 500;

/** Goal of a sprint: trimmed, 1 to 500 characters. */
export class SprintGoal {
  private constructor(readonly value: string) {}

  /** @throws InvalidSprintGoalError when the trimmed goal is empty or too long */
  static create(raw: string): SprintGoal {
    const value = raw.trim();
    if (value.length < 1 || value.length > GOAL_MAX) {
      throw new InvalidSprintGoalError('Sprint goal must be 1 to 500 characters');
    }
    return new SprintGoal(value);
  }

  /** Wraps a stored goal without checks. */
  static restore(value: string): SprintGoal {
    return new SprintGoal(value);
  }
}
