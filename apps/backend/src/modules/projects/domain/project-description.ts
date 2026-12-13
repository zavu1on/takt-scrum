import { InvalidProjectDescriptionError } from './projects.errors.js';

const DESCRIPTION_MAX = 2000;

/** Description of a project: trimmed, up to 2000 characters. An empty text means no description. */
export class ProjectDescription {
  private constructor(readonly value: string) {}

  /**
   * @returns the description, or null when the text is missing or blank
   * @throws InvalidProjectDescriptionError when the trimmed text is too long
   */
  static create(input: string | null | undefined): ProjectDescription | null {
    const value = input?.trim() ?? '';
    if (value === '') return null;
    if (value.length > DESCRIPTION_MAX) {
      throw new InvalidProjectDescriptionError('Project description must be up to 2000 characters');
    }
    return new ProjectDescription(value);
  }

  /** Wraps a stored description without checks. */
  static restore(value: string): ProjectDescription {
    return new ProjectDescription(value);
  }
}
