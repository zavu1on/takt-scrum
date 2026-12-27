import { describe, expect, it } from 'vitest';
import { startsArrhythmia } from './arrhythmia.js';
import { PulseConfig } from './pulse-config.js';

const config = PulseConfig.default();

describe('Arrhythmia', () => {
  it('starts when the score falls from 50 to 49', () => {
    expect(startsArrhythmia(50, 49, config)).toBe(true);
  });

  it('does not start while the score stays at 50', () => {
    expect(startsArrhythmia(59, 50, config)).toBe(false);
  });

  it('does not start again while the score stays in the zone, even when it falls further', () => {
    expect(startsArrhythmia(49, 49, config)).toBe(false);
    expect(startsArrhythmia(35, 20, config)).toBe(false);
  });

  it('starts with the first Pulse of a sprint that is already in the zone', () => {
    expect(startsArrhythmia(null, 35, config)).toBe(true);
  });
});
