import { Clock } from '../application/ports/clock.js';

/** A clock that a test sets by hand. */
export class FixedClock extends Clock {
  constructor(private current: Date) {
    super();
  }

  set(current: Date): void {
    this.current = current;
  }

  now(): Date {
    return this.current;
  }
}
