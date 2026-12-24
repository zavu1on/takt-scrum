import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { ServerClock } from './server-clock.js';

const JANUARY = new Date('2099-01-04T09:00:00Z');
const MARCH = new Date('2099-03-01T09:00:00Z');

describe('ServerClock', () => {
  const clock = new ServerClock();
  const readAfter = (time: Date, delayMs: number) =>
    clock.runAt(time, async () => {
      await sleep(delayMs);
      return clock.now();
    });

  it('shows the given time inside runAt, also after await', async () => {
    const seen = await clock.runAt(JANUARY, async () => {
      const before = clock.now();
      await sleep(5);
      return [before, clock.now()];
    });

    expect(seen).toEqual([JANUARY, JANUARY]);
  });

  it('does not show one run the time of another run at the same moment', async () => {
    expect(await Promise.all([readAfter(JANUARY, 10), readAfter(MARCH, 5)])).toEqual([
      JANUARY,
      MARCH,
    ]);
  });

  it('keeps the given time when a received Date is changed', () => {
    const given = new Date(JANUARY);

    const seen = clock.runAt(given, () => {
      clock.now().setUTCFullYear(2000);
      return clock.now();
    });

    expect(seen).toEqual(JANUARY);
    expect(given).toEqual(JANUARY);
  });

  it('does not show the given time after runAt', () => {
    clock.runAt(JANUARY, () => clock.now());

    expect(clock.now().getUTCFullYear()).toBeLessThan(2099);
  });
});
