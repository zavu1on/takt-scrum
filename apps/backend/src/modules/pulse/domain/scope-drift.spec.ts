import { describe, expect, it } from 'vitest';
import { scopeLog } from '../testing/pulse.factory.js';
import { ScopeDrift } from './scope-drift.js';
import type { ScopeLogEntry } from './scope-log.js';

/** The log is read from the newest entry to the oldest, so a test lists it in the order of events. */
const driftAfter = (...events: ScopeLogEntry[]) => ScopeDrift.of(events.toReversed());

describe('Scope drift', () => {
  it('counts an added issue, a removed issue and a grown estimate', () => {
    const drift = driftAfter(
      scopeLog.added('new', 3),
      scopeLog.removed('committed', 5),
      scopeLog.estimated('grown', 3, 5),
    );

    expect(drift.addedIssues).toBe(1);
    expect(drift.addedPoints).toBe(3);
    expect(drift.removedIssues).toBe(1);
    expect(drift.removedPoints).toBe(5);
    expect(drift.grownPoints).toBe(2);
  });

  it('does not count a lowered estimate', () => {
    expect(driftAfter(scopeLog.estimated('a', 8, 3)).grownPoints).toBe(0);
  });

  it('counts the first estimate given after the start as growth from 0', () => {
    expect(driftAfter(scopeLog.estimated('a', null, 5)).grownPoints).toBe(5);
  });

  it('ignores changes that have been undone', () => {
    const drift = driftAfter(
      scopeLog.removed('back', 5),
      scopeLog.added('back', 5),
      scopeLog.added('gone', 3),
      scopeLog.removed('gone', 3),
      scopeLog.estimated('same', 3, 5),
      scopeLog.estimated('same', 5, 3),
    );

    expect(drift.addedIssues).toBe(0);
    expect(drift.addedPoints).toBe(0);
    expect(drift.removedIssues).toBe(0);
    expect(drift.removedPoints).toBe(0);
    expect(drift.grownPoints).toBe(0);
  });

  it('compares an issue that came back with a new estimate with its estimate at the start', () => {
    const drift = driftAfter(scopeLog.removed('TKT-1', 3), scopeLog.added('TKT-1', 5));

    expect(drift.grownPoints).toBe(2);
    expect(drift.addedIssues).toBe(0);
    expect(drift.removedIssues).toBe(0);
  });

  it('counts a removed issue by its estimate at the start, not by a later one', () => {
    const drift = driftAfter(scopeLog.estimated('TKT-1', 5, 13), scopeLog.removed('TKT-1', 13));

    expect(drift.removedPoints).toBe(5);
    expect(drift.grownPoints).toBe(0);
  });

  it('counts an added issue by its current estimate', () => {
    const drift = driftAfter(scopeLog.added('new', 1), scopeLog.estimated('new', 1, 3));

    expect(drift.addedPoints).toBe(3);
    expect(drift.grownPoints).toBe(0);
  });
});
