import { Injectable } from '@nestjs/common';
import { ServerClock } from '../../../clock/server-clock.js';
import { Clock } from '../application/ports/clock.js';

/** The time of the server. */
@Injectable()
export class SystemClock extends Clock {
  constructor(private readonly serverClock: ServerClock) {
    super();
  }

  now(): Date {
    return this.serverClock.now();
  }
}
