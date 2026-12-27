import { describe, expect, it } from 'vitest';
import { aPulseIssue } from '../testing/pulse.factory.js';
import { PaceComponent } from './pace-component.js';
import { PulseConfig } from './pulse-config.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';

const done = (storyPoints: number | null) =>
  aPulseIssue({ storyPoints, status: PulseIssueStatuses.Done });
const open = (storyPoints: number | null) => aPulseIssue({ storyPoints });

function pace(issues: PulseIssue[], elapsed = 5, total = 10): PaceComponent {
  return PaceComponent.of({ issues, days: { elapsed, total } }, PulseConfig.default());
}

describe('Pace', () => {
  it('falls with the lag behind the ideal remaining work: a lag of 15% gives a half', () => {
    const component = pace([done(5), done(2), open(13)]);

    expect(component.lag).toBeCloseTo(0.15);
    expect(component.value).toBeCloseTo(0.5);
  });

  it('stays between 0 and 1, so being ahead of the plan gives 1', () => {
    expect(pace([done(12), open(8)]).value).toBe(1);
    expect(pace([done(10), open(10)]).value).toBe(1);
    expect(pace([done(2), done(2), open(16)]).value).toBe(0);
    expect(pace([open(20)]).value).toBe(0);
  });

  it('counts an issue added to the sprint in both the remaining work and the scope', () => {
    const before = [done(5), done(5), open(5), open(5)];

    const component = pace([...before, open(5)]);

    expect(component.value).toBeCloseTo(2 / 3);
  });

  it('expects nothing to remain after the end date of an overdue sprint', () => {
    const component = pace([done(13), done(5), open(2)], 10);

    expect(component.lag).toBeCloseTo(0.1);
    expect(component.value).toBeCloseTo(2 / 3);
  });

  it('weighs half while less than 20% of the working days have passed', () => {
    const nothingDone = [open(20)];

    const secondDay = pace(nothingDone, 1);
    const thirdDay = pace(nothingDone, 2);

    expect(secondDay.weight).toBeCloseTo(0.175);
    expect(secondDay.value).toBeCloseTo(2 / 3);
    expect(thirdDay.weight).toBe(0.35);
    expect(thirdDay.value).toBeCloseTo(1 / 3);
  });

  it('counts issues instead of points when no issue of the sprint is estimated', () => {
    const component = pace([done(null), done(null), open(null), open(null)]);

    expect(component.lag).toBeCloseTo(0);
    expect(component.value).toBe(1);
  });

  it('gives an issue without an estimate 0 points when another issue is estimated', () => {
    const component = pace([done(5), open(5), open(null), open(null), open(null)]);

    expect(component.lag).toBeCloseTo(0);
    expect(component.value).toBe(1);
  });

  it('has no data for a sprint without issues', () => {
    const component = pace([]);

    expect(component.value).toBeNull();
    expect(component.lag).toBeNull();
  });

  it('has no data for a sprint without working days', () => {
    const component = pace([open(5)], 0, 0);

    expect(component.value).toBeNull();
    expect(component.lag).toBeNull();
  });

  it('explains the lag as a share of the scope and as a size in points', () => {
    // 13 of 20 points are left in the middle of the sprint.
    expect(pace([done(5), done(2), open(13)]).reason()).toMatchObject({
      kind: 'pace',
      unit: 'points',
      lag: expect.closeTo(0.15),
      size: 3,
    });
  });

  it('explains the lag in issues when no issue of the sprint is estimated', () => {
    const component = pace([done(null), open(null), open(null), open(null)]);

    expect(component.reason()).toMatchObject({
      unit: 'issues',
      lag: expect.closeTo(0.25),
      size: 1,
    });
  });

  it('never gives the size of the lag as less than 1', () => {
    // The lag is 0.2 of one point after 2 of 10 working days.
    expect(pace([open(1)], 2).reason()).toMatchObject({
      unit: 'points',
      lag: expect.closeTo(0.2),
      size: 1,
    });
  });
});
