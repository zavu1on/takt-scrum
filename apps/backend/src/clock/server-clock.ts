import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

/** The single source of the current time of the server. */
@Injectable()
export class ServerClock {
  private readonly givenTime = new AsyncLocalStorage<Date>();

  /** @returns the time of the surrounding `runAt`, or the real time outside of it */
  now(): Date {
    const given = this.givenTime.getStore();
    return given === undefined ? new Date() : new Date(given);
  }

  /** Runs `work`, including its asynchronous continuations, as if the current time were `time`. */
  runAt<T>(time: Date, work: () => T): T {
    return this.givenTime.run(time, work);
  }
}
