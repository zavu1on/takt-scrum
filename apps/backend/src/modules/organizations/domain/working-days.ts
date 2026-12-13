import { InvalidWorkingDaysError } from './organizations.errors.js';

/** Non-empty set of ISO weekdays (1 is Monday, 7 is Sunday), stored as a bit mask. */
export class WorkingDays {
  private constructor(readonly days: readonly number[]) {}

  /** Monday to Friday. */
  static default(): WorkingDays {
    return new WorkingDays([1, 2, 3, 4, 5]);
  }

  /** @throws InvalidWorkingDaysError when the set is empty, has repeats or has a value outside 1 to 7 */
  static fromDays(days: readonly number[]): WorkingDays {
    const valid = days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7);
    if (days.length === 0 || !valid || new Set(days).size !== days.length) {
      throw new InvalidWorkingDaysError('Working days must be a non-empty set of weekdays 1 to 7');
    }
    return new WorkingDays(days.toSorted((a, b) => a - b));
  }

  /** Restores the days from a stored mask. */
  static fromMask(mask: number): WorkingDays {
    const days = [1, 2, 3, 4, 5, 6, 7].filter((day) => (mask & (1 << (day - 1))) !== 0);
    return WorkingDays.fromDays(days);
  }

  /** Bit 0 is Monday and bit 6 is Sunday. */
  toMask(): number {
    return this.days.reduce((mask, day) => mask | (1 << (day - 1)), 0);
  }
}
