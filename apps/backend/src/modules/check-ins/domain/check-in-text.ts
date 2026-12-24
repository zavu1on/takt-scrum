import { InvalidCheckInTextError } from './check-ins.errors.js';

// Same number as CHECK_IN_TEXT_MAX in @takt/contracts: the domain must not import contracts.
const TEXT_MAX = 2000;

/** An answer of a check-in: trimmed, 1 to 2000 characters. */
export class CheckInText {
  private constructor(readonly value: string) {}

  /** @throws InvalidCheckInTextError when the trimmed text is empty or too long */
  static create(raw: string): CheckInText {
    const value = raw.trim();
    if (value.length < 1 || value.length > TEXT_MAX) {
      throw new InvalidCheckInTextError('A check-in answer must be 1 to 2000 characters');
    }
    return new CheckInText(value);
  }

  /** Wraps a stored answer without checks. */
  static restore(value: string): CheckInText {
    return new CheckInText(value);
  }
}
