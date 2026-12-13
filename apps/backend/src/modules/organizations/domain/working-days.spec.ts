import { describe, expect, it } from 'vitest';
import { InvalidWorkingDaysError } from './organizations.errors.js';
import { WorkingDays } from './working-days.js';

describe('WorkingDays', () => {
  it('is Monday to Friday by default', () => {
    expect(WorkingDays.default().days).toEqual([1, 2, 3, 4, 5]);
  });

  it('stores days as a bit mask where bit 0 is Monday', () => {
    expect(WorkingDays.default().toMask()).toBe(0b0011111);
    expect(WorkingDays.fromDays([7, 1]).toMask()).toBe(0b1000001);
  });

  it('restores the days from a mask in ascending order', () => {
    expect(WorkingDays.fromMask(0b1000001).days).toEqual([1, 7]);
  });

  it('sorts the days', () => {
    expect(WorkingDays.fromDays([5, 1, 3]).days).toEqual([1, 3, 5]);
  });

  it.each([[[]], [[1, 1]], [[0]], [[8]], [[1.5]]])('rejects %j', (days) => {
    expect(() => WorkingDays.fromDays(days)).toThrow(InvalidWorkingDaysError);
  });
});
