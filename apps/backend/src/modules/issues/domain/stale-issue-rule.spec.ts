import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { anIssue } from '../testing/issue.factory.js';
import { IssuePriorities, IssueStatuses } from './issue-enums.js';
import { StaleIssueRule } from './stale-issue-rule.js';

const calendar = new WorkingCalendar('UTC', WorkingDays.default());

/** An issue that entered the status at noon of the day. */
const issueSince = (day: string, status = IssueStatuses.InProgress) =>
  anIssue({ status, statusChangedAt: new Date(`${day}T12:00:00Z`) });

const agingOf = (issue: ReturnType<typeof anIssue>, today: string, on = calendar) =>
  new StaleIssueRule().agingOf(issue, on, CalendarDate.parse(today));

const isStale = (issue: ReturnType<typeof anIssue>, today: string) =>
  new StaleIssueRule().isStale(issue, calendar, CalendarDate.parse(today));

describe('Stale issue', () => {
  it('has no movement once more than 2 working days have come after the day of the change', () => {
    const issue = issueSince('2027-01-04'); // Monday

    expect(isStale(issue, '2027-01-06')).toBe(false);
    expect(isStale(issue, '2027-01-07')).toBe(true);
  });

  it('lets an issue in work be quiet for 2 working days', () => {
    expect(StaleIssueRule.MAX_QUIET_WORKING_DAYS).toBe(2);
  });

  it('does not count the weekend', () => {
    const issue = issueSince('2027-01-08', IssueStatuses.Review); // Friday

    expect(isStale(issue, '2027-01-12')).toBe(false);
    expect(isStale(issue, '2027-01-13')).toBe(true);
  });

  it.each([IssueStatuses.Backlog, IssueStatuses.Todo, IssueStatuses.Done])(
    'is never an issue in %s, which is not work in progress',
    (status) => {
      expect(isStale(issueSince('2027-01-04', status), '2027-01-29')).toBe(false);
    },
  );

  it('counts anew after a status change', () => {
    const issue = issueSince('2027-01-04');
    expect(isStale(issue, '2027-01-11')).toBe(true);

    issue.apply(
      { status: IssueStatuses.Review },
      { hasChildren: false, now: new Date('2027-01-11T12:00:00Z') },
    );

    expect(isStale(issue, '2027-01-11')).toBe(false);
  });

  it('stays without movement when the issue is only edited', () => {
    const issue = issueSince('2027-01-04');

    issue.apply(
      { priority: IssuePriorities.High },
      { hasChildren: false, now: new Date('2027-01-11T12:00:00Z') },
    );

    expect(isStale(issue, '2027-01-11')).toBe(true);
  });

  it('is not an issue whose status changed later than today', () => {
    expect(isStale(issueSince('2027-01-15'), '2027-01-11')).toBe(false);
  });

  it('takes the day of the change in the time zone of the organization', () => {
    const moscow = new WorkingCalendar('Europe/Moscow', WorkingDays.default());
    // Monday 4 January in UTC, Tuesday 5 January in Moscow.
    const issue = anIssue({
      status: IssueStatuses.InProgress,
      statusChangedAt: new Date('2027-01-04T22:00:00Z'),
    });

    expect(new StaleIssueRule().isStale(issue, moscow, CalendarDate.parse('2027-01-07'))).toBe(
      false,
    );
  });
});

describe('Issue aging', () => {
  it('appears on the third working day after the change', () => {
    const issue = issueSince('2027-01-04'); // Monday

    expect(agingOf(issue, '2027-01-06')).toBeNull();
    expect(agingOf(issue, '2027-01-07')).toEqual({ days: 3, level: 'low' });
  });

  it('grows stronger with each day above the threshold and stays at the top level', () => {
    const issue = issueSince('2027-01-04'); // Monday

    expect(agingOf(issue, '2027-01-07')).toEqual({ days: 3, level: 'low' });
    expect(agingOf(issue, '2027-01-08')).toEqual({ days: 4, level: 'medium' });
    expect(agingOf(issue, '2027-01-11')).toEqual({ days: 5, level: 'high' });
    expect(agingOf(issue, '2027-01-12')).toEqual({ days: 6, level: 'high' });
  });

  it('does not grow on the weekend', () => {
    const issue = issueSince('2027-01-05', IssueStatuses.Review); // Tuesday

    expect(agingOf(issue, '2027-01-08')?.days).toBe(3);
    expect(agingOf(issue, '2027-01-09')?.days).toBe(3);
    expect(agingOf(issue, '2027-01-11')?.days).toBe(4);
  });

  it('counts Saturday in a week from Monday to Saturday', () => {
    const sixDays = new WorkingCalendar('UTC', WorkingDays.fromDays([1, 2, 3, 4, 5, 6]));
    const issue = issueSince('2027-01-07'); // Thursday

    expect(agingOf(issue, '2027-01-11', sixDays)?.days).toBe(3);
  });

  it('takes today in the time zone of the organization', () => {
    const moscow = new WorkingCalendar('Europe/Moscow', WorkingDays.default());
    const issue = issueSince('2027-01-04');
    // Still Wednesday in UTC, already Thursday 00:30 in Moscow.
    const today = moscow.dayOf(new Date('2027-01-06T21:30:00Z'));

    expect(new StaleIssueRule().agingOf(issue, moscow, today)?.days).toBe(3);
  });

  it.each([IssueStatuses.Backlog, IssueStatuses.Todo, IssueStatuses.Done])(
    'never marks an issue in %s',
    (status) => {
      expect(agingOf(issueSince('2027-01-04', status), '2027-01-11')).toBeNull();
    },
  );

  it('disappears after a status change and stays after an edit', () => {
    const moved = issueSince('2027-01-04');
    const edited = issueSince('2027-01-04', IssueStatuses.InProgress);
    const change = { hasChildren: false, now: new Date('2027-01-11T12:00:00Z') };

    moved.apply({ status: IssueStatuses.Review }, change);
    edited.apply({ priority: IssuePriorities.High }, change);

    expect(agingOf(moved, '2027-01-11')).toBeNull();
    expect(agingOf(edited, '2027-01-11')?.days).toBe(5);
  });
});
