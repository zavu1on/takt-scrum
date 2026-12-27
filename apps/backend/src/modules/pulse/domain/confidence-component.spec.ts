import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { ConfidenceComponent, type ConfidenceReport } from './confidence-component.js';
import { PulseConfig } from './pulse-config.js';

const calendar = new WorkingCalendar('UTC', WorkingDays.default());
const report = (userId: string, date: string, level: number): ConfidenceReport => ({
  userId,
  date: CalendarDate.parse(date),
  level,
});

function confidence(
  reports: ConfidenceReport[],
  participantIds: string[],
  today: string,
): ConfidenceComponent {
  return ConfidenceComponent.of(
    { reports, participantIds, calendar, today: CalendarDate.parse(today) },
    PulseConfig.default(),
  );
}

describe('Confidence', () => {
  it('takes the check-ins of the last 2 working days, today included', () => {
    const component = confidence(
      [
        report('boris', '2027-01-07', 1),
        report('boris', '2027-01-08', 4),
        report('boris', '2027-01-11', 2),
        report('anna', '2027-01-11', 3),
      ],
      ['anna', 'boris', 'vera'],
      '2027-01-11',
    );

    expect(component.averageConfidence).toBe(3);
    expect(component.participation).toBeCloseTo(2 / 3);
    expect(component.value).toBeCloseTo(0.55);
  });

  it('takes the 2 previous working days on a day off', () => {
    const component = confidence(
      [report('boris', '2027-01-07', 5), report('boris', '2027-01-08', 3)],
      ['boris'],
      '2027-01-10',
    );

    expect(component.value).toBeCloseTo(0.825);
  });

  it('counts an author who is not on the participant list as a participant', () => {
    const members = ['anna', 'boris', 'vera'];

    expect(confidence([], members, '2027-01-11').value).toBeNull();
    const component = confidence([report('oleg', '2027-01-11', 3)], members, '2027-01-11');

    expect(component.participation).toBe(0.25);
  });

  it('keeps the confidence of an author who has been removed from the project', () => {
    // Boris has left the project, so only the two others are on the list.
    const component = confidence(
      [report('boris', '2027-01-11', 1)],
      ['anna', 'vera'],
      '2027-01-11',
    );

    expect(component.participation).toBeCloseTo(1 / 3);
    expect(component.averageConfidence).toBe(1);
  });

  it('has no data when the last check-in is older than 2 working days', () => {
    const component = confidence([report('boris', '2027-01-07', 1)], ['boris'], '2027-01-12');

    expect(component.value).toBeNull();
    expect(component.averageConfidence).toBeNull();
    expect(component.participation).toBeNull();
  });

  it('explains a low confidence with the average level', () => {
    const component = confidence(
      [report('boris', '2027-01-11', 1)],
      ['anna', 'boris'],
      '2027-01-11',
    );

    expect(component.reason()).toEqual({ kind: 'confidence', average: 1 });
  });

  it('explains a confident but silent team with the participation', () => {
    const component = confidence(
      [report('boris', '2027-01-11', 5)],
      ['anna', 'boris', 'vera', 'gleb', 'oleg'],
      '2027-01-11',
    );

    expect(component.reason()).toEqual({
      kind: 'participation',
      authors: 1,
      participants: 5,
      days: 2,
    });
  });

  it('explains equal losses with the confidence', () => {
    // A level of 4 and 5 authors of 12 both take 0.175 of the value.
    const members = Array.from({ length: 12 }, (_, index) => `user-${index}`);
    const component = confidence(
      members.slice(0, 5).map((userId) => report(userId, '2027-01-11', 4)),
      members,
      '2027-01-11',
    );

    expect(component.reason()).toEqual({ kind: 'confidence', average: 4 });
  });

  it('has no reason when the window has no check-ins', () => {
    const component = confidence([report('boris', '2027-01-07', 1)], ['boris'], '2027-01-12');

    expect(component.reason()).toBeNull();
  });

  it('has no reason when everyone is fully confident', () => {
    const component = confidence([report('boris', '2027-01-11', 5)], ['boris'], '2027-01-11');

    expect(component.reason()).toBeNull();
  });
});
