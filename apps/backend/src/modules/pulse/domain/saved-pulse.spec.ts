import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseConfig } from './pulse-config.js';
import { type PulseCalculation, SavedPulse } from './saved-pulse.js';

const day = (text: string) => CalendarDate.parse(text);
const TODAY = day('2027-01-11');
const config = PulseConfig.default();

/** Measured today, a moment ago, and after the last change of the sprint. */
function aSavedPulse(calculation: Partial<PulseCalculation> = {}, changedNo = 0): SavedPulse {
  return new SavedPulse('sprint-1', changedNo, {
    day: TODAY,
    score: 100,
    breakdown: [],
    reasons: [],
    measuredNo: 5,
    ageMinutes: 0,
    ...calculation,
  });
}

describe('Saved Pulse', () => {
  it('is fresh when it was measured today, after the last change and just now', () => {
    expect(aSavedPulse().isFresh(TODAY, config)).toBe(true);
  });

  it('is stale on another day of the organization', () => {
    expect(aSavedPulse().isFresh(day('2027-01-12'), config)).toBe(false);
  });

  it('is stale when the sprint has changed after the calculation was started', () => {
    expect(aSavedPulse({ measuredNo: 5 }, 6).isFresh(TODAY, config)).toBe(false);
  });

  it('is stale without a calculation', () => {
    expect(new SavedPulse('sprint-1', 1, null).isFresh(TODAY, config)).toBe(false);
  });

  it('is still fresh 14 minutes after it was saved', () => {
    expect(aSavedPulse({ ageMinutes: 14 }).isFresh(TODAY, config)).toBe(true);
  });

  it('is stale 16 minutes after it was saved', () => {
    expect(aSavedPulse({ ageMinutes: 16 }).isFresh(TODAY, config)).toBe(false);
  });
});
