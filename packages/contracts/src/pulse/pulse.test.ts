import { describe, expect, it } from 'vitest';
import { sprintPulseResponseSchema } from './pulse.js';

describe('sprintPulseResponseSchema', () => {
  it('accepts the pulse of a healthy sprint', () => {
    const result = sprintPulseResponseSchema.safeParse({ score: 100, zone: 'steady' });

    expect(result.data).toEqual({ score: 100, zone: 'steady' });
  });

  it.each(['steady', 'skip', 'arrhythmia'])('accepts the %s zone', (zone) => {
    expect(sprintPulseResponseSchema.safeParse({ score: 50, zone }).success).toBe(true);
  });

  it('rejects a score below 0', () => {
    expect(sprintPulseResponseSchema.safeParse({ score: -1, zone: 'steady' }).success).toBe(false);
  });

  it('rejects a score above 100', () => {
    expect(sprintPulseResponseSchema.safeParse({ score: 101, zone: 'steady' }).success).toBe(false);
  });

  it('rejects a score that is not a whole number', () => {
    expect(sprintPulseResponseSchema.safeParse({ score: 79.5, zone: 'steady' }).success).toBe(
      false,
    );
  });

  it.each([0, 79])('accepts a score of %i', (score) => {
    expect(sprintPulseResponseSchema.safeParse({ score, zone: 'skip' }).success).toBe(true);
  });

  it('rejects an unknown zone', () => {
    expect(sprintPulseResponseSchema.safeParse({ score: 50, zone: 'flatline' }).success).toBe(
      false,
    );
  });

  it('rejects a response without a score', () => {
    expect(sprintPulseResponseSchema.safeParse({ zone: 'steady' }).success).toBe(false);
  });

  it('rejects a response without a zone', () => {
    expect(sprintPulseResponseSchema.safeParse({ score: 100 }).success).toBe(false);
  });
});
