import { describe, expect, it } from 'vitest';
import { InvalidConfidenceError } from './check-ins.errors.js';
import { Confidence } from './confidence.js';

describe('Confidence', () => {
  it.each([1, 2, 3, 4, 5])('accepts the level %d', (level) => {
    expect(Confidence.of(level).level).toBe(level);
  });

  it.each([0, 6, 3.5, Number.NaN])('rejects %d, which is not a level from 1 to 5', (level) => {
    expect(() => Confidence.of(level)).toThrow(InvalidConfidenceError);
  });
});
