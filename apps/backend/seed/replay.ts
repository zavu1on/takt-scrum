import type { ServerClock } from '../src/clock/server-clock.js';

/** One thing that happened in the demo. */
export interface DemoEvent {
  at: Date;
  run: () => Promise<unknown>;
}

/**
 * Runs the events from the earliest to the latest, each one with its own time as the server time.
 * Events of the same moment keep the order of the list.
 */
export async function replay(clock: ServerClock, events: readonly DemoEvent[]): Promise<void> {
  for (const event of events.toSorted((a, b) => a.at.getTime() - b.at.getTime())) {
    await clock.runAt(event.at, event.run);
  }
}
