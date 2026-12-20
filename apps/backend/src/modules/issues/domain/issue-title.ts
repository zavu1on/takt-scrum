import { InvalidIssueTitleError } from './issues.errors.js';

const TITLE_MAX = 255;

/** Title of an issue: trimmed, 1 to 255 characters. */
export class IssueTitle {
  private constructor(readonly value: string) {}

  /** @throws InvalidIssueTitleError when the trimmed title is empty or too long */
  static of(raw: string): IssueTitle {
    const value = raw.trim();
    if (value.length < 1 || value.length > TITLE_MAX) {
      throw new InvalidIssueTitleError('Issue title must be 1 to 255 characters');
    }
    return new IssueTitle(value);
  }

  /** Wraps a stored title without checks. */
  static restore(value: string): IssueTitle {
    return new IssueTitle(value);
  }

  equals(other: IssueTitle): boolean {
    return this.value === other.value;
  }
}
