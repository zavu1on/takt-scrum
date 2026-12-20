import { InvalidSprintLengthError } from './projects.errors.js';

const ALLOWED_DAYS = [7, 14, 21, 28];
const DEFAULT_DAYS = 14;

/** Default length of a sprint of the project in days: 7, 14, 21 or 28. */
export class SprintLength {
  private constructor(readonly days: number) {}

  /**
   * @param days the chosen length, or undefined for the default of 14 days
   * @throws InvalidSprintLengthError when the length is not allowed
   */
  static create(days: number | undefined): SprintLength {
    const value = days ?? DEFAULT_DAYS;
    if (!ALLOWED_DAYS.includes(value)) {
      throw new InvalidSprintLengthError('Sprint length must be 7, 14, 21 or 28 days');
    }
    return new SprintLength(value);
  }

  /** Wraps a stored length without checks. */
  static restore(days: number): SprintLength {
    return new SprintLength(days);
  }
}
