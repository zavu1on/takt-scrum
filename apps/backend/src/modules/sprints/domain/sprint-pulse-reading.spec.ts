import { describe, expect, it } from 'vitest';
import { SprintPulseReading, SprintPulseZones } from './sprint-pulse-reading.js';
import { InvalidSprintPulseError } from './sprints.errors.js';

describe('SprintPulseReading', () => {
  it.each([0, 76, 100])('holds the score %i with its zone', (score) => {
    const reading = SprintPulseReading.of(score, SprintPulseZones.Skip);

    expect(reading.score).toBe(score);
    expect(reading.zone).toBe(SprintPulseZones.Skip);
  });

  it.each([-1, 101, 75.5, Number.NaN])('does not accept the score %s', (score) => {
    expect(() => SprintPulseReading.of(score, SprintPulseZones.Steady)).toThrow(
      InvalidSprintPulseError,
    );
  });
});
