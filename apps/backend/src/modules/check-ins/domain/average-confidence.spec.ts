import { describe, expect, it } from 'vitest';
import { AverageConfidence } from './average-confidence.js';
import { Confidence } from './confidence.js';

const levels = (...values: number[]) => values.map((value) => Confidence.of(value));

describe('Average confidence', () => {
  it('is the arithmetic mean of the levels without rounding', () => {
    expect(AverageConfidence.of(levels(5, 4, 4))).toBe(13 / 3);
  });

  it('is empty while there are no check-ins', () => {
    expect(AverageConfidence.of([])).toBeNull();
  });
});
