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
