import { describe, expect, it } from 'vitest';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseComponentKinds } from './pulse-component.js';
import { PulseConfig } from './pulse-config.js';
import { PaceReason, PulseUnits } from './pulse-reason.js';
import { PulseSnapshot } from './pulse-snapshot.js';

const calendarIn = (timeZone: string) => new WorkingCalendar(timeZone, WorkingDays.default());
const MOSCOW = calendarIn('Europe/Moscow');

const isDue = (moment: string, calendar = MOSCOW) =>
  PulseSnapshot.isDue(calendar, new Date(moment), PulseConfig.default());

// 2027-01-11 is a Monday and 2027-01-09 is a Saturday. Moscow is UTC+3.
describe('PulseSnapshot', () => {
  it('keeps the score, the composition and the reasons of the Pulse', () => {
    const pulse = {
      score: 79,
      breakdown: [{ kind: PulseComponentKinds.Pace, value: 0.5, weight: 0.35 }],
      reasons: [new PaceReason(PulseUnits.Points, 0.15, 3)],
    };
    const taken = {
      id: 'snapshot-1',
      organizationId: 'org-1',
      sprintId: 'sprint-1',
      date: CalendarDate.parse('2027-01-11'),
      createdAt: new Date('2027-01-11T15:00:00Z'),
    };

    expect(PulseSnapshot.take({ ...taken, pulse })).toStrictEqual(
      PulseSnapshot.restore({
        ...taken,
        score: 79,
        components: pulse.breakdown,
        reasons: pulse.reasons,
      }),
    );
  });

  describe('time of the daily snapshot', () => {
    it('has not come at 17:59 in the zone of the organization', () => {
      expect(isDue('2027-01-11T14:59:00Z')).toBe(false);
    });

    it('comes at 18:00 in the zone of the organization', () => {
      expect(isDue('2027-01-11T15:00:00Z')).toBe(true);
    });

    it('comes in Tokyo while Moscow still waits for it', () => {
      expect(isDue('2027-01-11T09:00:00Z', calendarIn('Asia/Tokyo'))).toBe(true);
      expect(isDue('2027-01-11T09:00:00Z')).toBe(false);
    });

    it('lasts until the end of the day', () => {
      expect(isDue('2027-01-11T20:59:00Z')).toBe(true);
    });

    it('is gone at midnight, so a missed day is not taken later', () => {
      expect(isDue('2027-01-11T21:00:00Z')).toBe(false);
      expect(isDue('2027-01-12T06:00:00Z')).toBe(false);
    });

    it('does not come on a day off', () => {
      expect(isDue('2027-01-09T15:00:00Z')).toBe(false);
    });

    it('comes at 18:00 in a zone with an offset of 45 minutes', () => {
      const kathmandu = calendarIn('Asia/Kathmandu');
      expect(isDue('2027-01-11T12:14:00Z', kathmandu)).toBe(false);
      expect(isDue('2027-01-11T12:15:00Z', kathmandu)).toBe(true);
    });
  });
});
