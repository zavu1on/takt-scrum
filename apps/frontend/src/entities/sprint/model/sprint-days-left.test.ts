import { sprintDaysLeft } from './sprint-days-left';

const at = (iso: string) => new Date(iso);

describe('sprintDaysLeft', () => {
  it('counts 6 days when the sprint ends on 17 January and today is 11 January', () => {
    expect(sprintDaysLeft('2027-01-17', at('2027-01-11T12:00:00Z'), 'UTC')).toEqual({
      kind: 'left',
      days: 6,
    });
  });

  it('is the last day on the end date', () => {
    expect(sprintDaysLeft('2027-01-17', at('2027-01-17T09:00:00Z'), 'UTC')).toEqual({
      kind: 'lastDay',
    });
  });

  it('is 2 days overdue on 19 January', () => {
    expect(sprintDaysLeft('2027-01-17', at('2027-01-19T09:00:00Z'), 'UTC')).toEqual({
      kind: 'overdue',
      days: 2,
    });
  });

  it('takes today in the time zone of the organization', () => {
    const now = at('2027-01-10T21:30:00Z');
    expect(sprintDaysLeft('2027-01-17', now, 'Europe/Moscow')).toEqual({ kind: 'left', days: 6 });
    expect(sprintDaysLeft('2027-01-17', now, 'UTC')).toEqual({ kind: 'left', days: 7 });
  });

  it('is not shifted by a daylight saving change', () => {
    expect(sprintDaysLeft('2027-03-30', at('2027-03-25T12:00:00Z'), 'Europe/Berlin')).toEqual({
      kind: 'left',
      days: 5,
    });
  });
});
