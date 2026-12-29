import { describe, expect, it } from 'vitest';
import { REPORT_SPRINT_COUNT, Velocity, VELOCITY_SPRINT_COUNT } from './velocity.js';

describe('Velocity', () => {
  it('covers the three latest completed sprints in planning', () => {
    expect(VELOCITY_SPRINT_COUNT).toBe(3);
  });

  it('covers the six latest completed sprints in the report', () => {
    expect(REPORT_SPRINT_COUNT).toBe(6);
  });

  it('has no average and counts no sprint when no sprint is completed', () => {
    expect(Velocity.of([])).toMatchObject({ average: null, sprintCount: 0 });
  });

  it('equals the completed points of a single sprint', () => {
    expect(Velocity.of([20])).toMatchObject({ average: 20, sprintCount: 1 });
  });

  it('averages the given sprints and counts them', () => {
    expect(Velocity.of([22, 21, 20])).toMatchObject({ average: 21, sprintCount: 3 });
  });

  it('does not round a fractional average', () => {
    expect(Velocity.of([21, 21, 20]).average).toBe(62 / 3);
  });

  it('counts a sprint with zero completed points', () => {
    expect(Velocity.of([30, 0])).toMatchObject({ average: 15, sprintCount: 2 });
  });

  it('counts a sprint without completed points as zero', () => {
    expect(Velocity.of([30, null])).toMatchObject({ average: 15, sprintCount: 2 });
  });
});
