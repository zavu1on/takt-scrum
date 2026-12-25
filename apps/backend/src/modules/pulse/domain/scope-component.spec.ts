import { describe, expect, it } from 'vitest';
import { scopeLog } from '../testing/pulse.factory.js';
import { PulseConfig } from './pulse-config.js';
import { ScopeComponent } from './scope-component.js';
import type { ScopeLogEntry } from './scope-log.js';

/** A commitment of 20 points in 4 issues; the events are listed in the order they happened. */
function scope(events: ScopeLogEntry[], committedPoints = 20): ScopeComponent {
  return ScopeComponent.of(
    { log: events.toReversed(), committedPoints, committedIssueCount: 4 },
    PulseConfig.default(),
  );
}

describe('Scope stability', () => {
  it('falls with added points, grown estimates and half of the removed points', () => {
    expect(scope([scopeLog.added('new', 3)]).value).toBeCloseTo(0.4);
    expect(scope([scopeLog.removed('a', 5)]).value).toBeCloseTo(0.5);
    expect(scope([scopeLog.estimated('a', 3, 5)]).value).toBeCloseTo(0.6);
  });

  it('stays between 0 and 1: growth of a quarter or more gives 0', () => {
    expect(scope([scopeLog.added('new', 5)]).value).toBe(0);
    expect(scope([scopeLog.added('new', 13)]).value).toBe(0);
    expect(scope([scopeLog.estimated('a', 8, 3)]).value).toBe(1);
  });

  it('counts issues instead of points when no issue was estimated at the start', () => {
    const component = scope(
      [
        scopeLog.removed('a', null),
        scopeLog.estimated('b', null, 8),
        scopeLog.estimated('c', null, 13),
      ],
      0,
    );

    expect(component.netChange).toBe(0.5);
    expect(component.value).toBeCloseTo(0.5);
  });

  it.each([
    ['a removed commitment issue', [scopeLog.removed('a', 5)], 2.5, 0.5],
    [
      'an issue back with a new estimate',
      [scopeLog.removed('a', 3), scopeLog.added('a', 5)],
      2,
      0.6,
    ],
    [
      'growth before a removal',
      [scopeLog.estimated('a', 5, 13), scopeLog.removed('a', 13)],
      2.5,
      0.5,
    ],
    [
      'an added issue with a new estimate',
      [scopeLog.added('n', 1), scopeLog.estimated('n', 1, 3)],
      3,
      0.4,
    ],
  ])('takes one net change per issue: %s', (_case, events, netChange, value) => {
    const component = scope(events);

    expect(component.netChange).toBe(netChange);
    expect(component.value).toBeCloseTo(value);
  });

  it('explains added and removed size apart, each as a share of the commitment', () => {
    const component = scope([scopeLog.added('new', 3), scopeLog.removed('a', 5)]);

    expect(component.reason()).toMatchObject({
      kind: 'scope',
      unit: 'points',
      added: { size: 3, share: 0.15 },
      removed: { size: 5, share: 0.25 },
    });
  });

  it('counts a grown estimate as added size, together with a new issue', () => {
    const component = scope([scopeLog.added('new', 1), scopeLog.estimated('a', 3, 5)]);

    expect(component.reason()).toMatchObject({
      added: { size: 3, share: 0.15 },
      removed: { size: 0, share: 0 },
    });
  });

  it('explains a sprint that has only lost issues', () => {
    expect(scope([scopeLog.removed('a', 5)]).reason()).toMatchObject({
      added: { size: 0, share: 0 },
      removed: { size: 5, share: 0.25 },
    });
  });

  it('explains the change in issues when no issue was estimated at the start', () => {
    const component = scope([scopeLog.added('new', null), scopeLog.added('other', null)], 0);

    expect(component.reason()).toMatchObject({
      unit: 'issues',
      added: { size: 2, share: 0.5 },
      removed: { size: 0, share: 0 },
    });
  });
});
