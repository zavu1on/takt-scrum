import { Clock } from '../application/ports/clock.js';

/** Clock that always shows the same time. */
export class FixedClock extends Clock {
  constructor(private readonly current: Date) {
    super();
  }

  now(): Date {
    return this.current;
  }
}
