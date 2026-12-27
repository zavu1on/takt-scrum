import { InvalidConfidenceError } from './check-ins.errors.js';

/** How sure the author is that the sprint goal will be reached: a whole number from 1 to 5. */
export class Confidence {
  private constructor(readonly level: number) {}

  /** @throws InvalidConfidenceError when the level is not a whole number from 1 to 5 */
  static of(level: number): Confidence {
    if (!Number.isInteger(level) || level < 1 || level > 5) {
      throw new InvalidConfidenceError('Confidence must be a whole number from 1 to 5');
    }
    return new Confidence(level);
  }
}
