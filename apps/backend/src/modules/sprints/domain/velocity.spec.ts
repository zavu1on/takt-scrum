import { describe, expect, it } from 'vitest';
import { averageVelocity, VELOCITY_SPRINT_COUNT } from './velocity.js';

describe('Velocity', () => {
  it('averages over the three latest completed sprints', () => {
    expect(VELOCITY_SPRINT_COUNT).toBe(3);
  });

  it('is empty when no sprint is completed', () => {
    expect(averageVelocity([])).toBeNull();
  });

  it('equals the completed points of a single sprint', () => {
    expect(averageVelocity([20])).toBe(20);
  });

  it('averages the given sprints', () => {
    expect(averageVelocity([22, 21, 20])).toBe(21);
  });

  it('does not round a fractional average', () => {
    expect(averageVelocity([21, 21, 20])).toBe(62 / 3);
  });

  it('counts a sprint without completed points as zero', () => {
    expect(averageVelocity([30, null])).toBe(15);
  });
});
