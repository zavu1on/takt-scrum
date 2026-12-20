import { InvalidProjectNameError } from './projects.errors.js';

const NAME_MIN = 2;
const NAME_MAX = 64;

/** Display name of a project: trimmed, 2 to 64 characters. */
export class ProjectName {
  private constructor(readonly value: string) {}

  /** @throws InvalidProjectNameError when the trimmed name is too short or too long */
  static create(input: string): ProjectName {
    const value = input.trim();
    if (value.length < NAME_MIN || value.length > NAME_MAX) {
      throw new InvalidProjectNameError('Project name must be 2 to 64 characters');
    }
    return new ProjectName(value);
  }

  /** Wraps a stored name without checks. */
  static restore(value: string): ProjectName {
    return new ProjectName(value);
  }
}
