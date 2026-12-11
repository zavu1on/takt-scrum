import { InvalidTimeZoneError } from './profile.errors.js';

/** IANA time zone name. */
export class TimeZone {
  private constructor(readonly value: string) {}

  /** @throws InvalidTimeZoneError when the name is not known */
  static create(value: string): TimeZone {
    try {
      // `Intl.supportedValuesOf` has no `UTC` and no aliases, so the formatter is the check.
      Intl.DateTimeFormat('en-US', { timeZone: value });
    } catch {
      throw new InvalidTimeZoneError(`Unknown time zone: ${value}`);
    }
    return new TimeZone(value);
  }

  /** Wraps a stored name without checks. */
  static restore(value: string): TimeZone {
    return new TimeZone(value);
  }
}
