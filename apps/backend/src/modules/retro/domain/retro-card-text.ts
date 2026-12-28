import { InvalidRetroCardTextError } from './retro.errors.js';

/** The plain text of a retro card. Markup in it has no meaning. */
export class RetroCardText {
  // Repeated in the contracts, because the domain does not depend on them.
  static readonly MAX_LENGTH = 500;

  private constructor(readonly value: string) {}

  /** @throws InvalidRetroCardTextError when the text is empty, too long or has a NUL character */
  static create(text: string): RetroCardText {
    // PostgreSQL cannot store NUL.
    if (text.includes('\u0000')) {
      throw new InvalidRetroCardTextError('The text must not contain NUL');
    }
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > RetroCardText.MAX_LENGTH) {
      throw new InvalidRetroCardTextError(
        `The text must have 1 to ${RetroCardText.MAX_LENGTH} characters`,
      );
    }
    return new RetroCardText(trimmed);
  }

  /** Restores a stored text. The rules are not checked. */
  static restore(value: string): RetroCardText {
    return new RetroCardText(value);
  }
}
