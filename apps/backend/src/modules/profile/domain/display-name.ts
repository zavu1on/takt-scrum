import { InvalidDisplayNameError } from './profile.errors.js';

export const DISPLAY_NAME_MAX_LENGTH = 64;

/** Name of a user: 1 to 64 characters after trimming spaces at the edges. */
export class DisplayName {
  private constructor(readonly value: string) {}

  /** @throws InvalidDisplayNameError when the trimmed name has not 1 to 64 characters */
  static create(raw: string): DisplayName {
    const value = raw.trim();
    if (value.length < 1 || value.length > DISPLAY_NAME_MAX_LENGTH) {
      throw new InvalidDisplayNameError(
        `Display name must have 1 to ${DISPLAY_NAME_MAX_LENGTH} characters`,
      );
    }
    return new DisplayName(value);
  }

  /** Wraps a stored name without checks, so an old row cannot make a profile unreadable. */
  static restore(value: string): DisplayName {
    return new DisplayName(value);
  }
}
