import { describe, expect, it } from 'vitest';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { IssueAgingLevels, IssueStatuses } from './issue-enums.js';
import { IssueWorkHistory, type StatusChange } from './issue-work-history.js';

// Monday to Friday in Moscow (UTC+3).
const calendar = new WorkingCalendar('Europe/Moscow', WorkingDays.fromDays([1, 2, 3, 4, 5]));

/** Noon in Moscow of a day of January 2027, or of December 2026. */
const noon = (day: number, month: '01' | '12' = '01') =>
  new Date(`${month === '01' ? 2027 : 2026}-${month}-${String(day).padStart(2, '0')}T09:00:00Z`);

// The sprint starts on Monday 4 January at 10:00 and is completed on Friday 15 January at 15:00.
const START = new Date('2027-01-04T07:00:00Z');
const COMPLETION = new Date('2027-01-15T12:00:00Z');
const WHOLE_SPRINT = [{ from: START, to: COMPLETION }];

const blocked = (at: Date) => ({ at, blocked: true });
const unblocked = (at: Date) => ({ at, blocked: false });
const moved = (at: Date, from: IssueStatuses, to: IssueStatuses): StatusChange => ({
  at,
  from,
  to,
});

const aHistory = (facts: Partial<ConstructorParameters<typeof IssueWorkHistory>[0]> = {}) =>
  new IssueWorkHistory({
    status: IssueStatuses.Todo,
    statusChanges: [],
    blockEvents: [],
    ...facts,
  });

describe('IssueWorkHistory', () => {
  describe('the longest stall', () => {
    it('is the longest of the stalls of the issue, not their sum', () => {
      const history = aHistory({
        status: IssueStatuses.Review,
        statusChanges: [
          moved(noon(4), IssueStatuses.Todo, IssueStatuses.InProgress),
          moved(noon(7), IssueStatuses.InProgress, IssueStatuses.Review),
        ],
      });

      expect(history.longestStallIn(WHOLE_SPRINT, calendar)).toMatchObject({
        days: 6,
        level: IssueAgingLevels.High,
      });
    });

    it('is nothing when the issue was quiet for 2 working days only', () => {
      const history = aHistory({
        status: IssueStatuses.InProgress,
        statusChanges: [moved(noon(13), IssueStatuses.Todo, IssueStatuses.InProgress)],
      });

      expect(history.longestStallIn(WHOLE_SPRINT, calendar)).toBeNull();
    });

    it('counts from the day of entry and ends on the day of the status change', () => {
      // In work since December, done on Friday 8 January.
      const history = aHistory({
        status: IssueStatuses.Done,
        statusChanges: [
          moved(noon(21, '12'), IssueStatuses.Todo, IssueStatuses.InProgress),
          moved(noon(8), IssueStatuses.InProgress, IssueStatuses.Done),
        ],
      });

      expect(history.longestStallIn(WHOLE_SPRINT, calendar)?.days).toBe(4);
    });

    it('is nothing for an issue that waited in To Do', () => {
      expect(aHistory().longestStallIn(WHOLE_SPRINT, calendar)).toBeNull();
    });

    it('takes the current status for an issue without status changes', () => {
      const history = aHistory({ status: IssueStatuses.InProgress });

      // 5 to 15 January without the weekend.
      expect(history.longestStallIn(WHOLE_SPRINT, calendar)?.days).toBe(9);
    });
  });

  describe('blocked days', () => {
    const daysOf = (...blockEvents: { at: Date; blocked: boolean }[]) =>
      aHistory({ blockEvents }).blockedDaysIn(WHOLE_SPRINT, calendar);

    it('adds up the working days of several blocks and counts a shared day once', () => {
      // Tuesday to Wednesday noon, then Wednesday afternoon to Thursday.
      const days = daysOf(
        blocked(noon(5)),
        unblocked(noon(6)),
        blocked(new Date('2027-01-06T12:00:00Z')),
        unblocked(noon(7)),
      );

      expect(days).toBe(3);
    });

    it('counts a block of one hour as one day', () => {
      expect(daysOf(blocked(noon(5)), unblocked(new Date('2027-01-05T10:00:00Z')))).toBe(1);
    });

    it('does not count the days of a weekend', () => {
      expect(daysOf(blocked(noon(9)), unblocked(noon(10)))).toBe(0);
    });

    it('counts up to the completion day when the block has not ended', () => {
      expect(daysOf(blocked(noon(14)))).toBe(2);
    });

    it('counts up to the completion day when the block ends after the completion', () => {
      expect(daysOf(blocked(noon(14)), unblocked(noon(20)))).toBe(2);
    });

    it('counts from the start when the block began before it', () => {
      expect(daysOf(blocked(noon(28, '12')), unblocked(noon(5)))).toBe(2);
    });

    it('takes a repeated block as a new reason, not as a new block', () => {
      expect(daysOf(blocked(noon(5)), blocked(noon(6)), unblocked(noon(7)))).toBe(3);
    });

    it('takes an issue as blocked before a first event that unblocks it', () => {
      expect(daysOf(unblocked(noon(5)))).toBe(2);
    });

    it('does not count an interval without length', () => {
      expect(daysOf(blocked(noon(5)), unblocked(noon(5)))).toBe(0);
    });

    it('does not count the next day for a block that ends at midnight', () => {
      // Midnight of 6 January in Moscow.
      expect(daysOf(blocked(noon(5)), unblocked(new Date('2027-01-05T21:00:00Z')))).toBe(1);
    });

    it('counts a block in To Do and stops in Done, which does not unblock the issue', () => {
      const history = aHistory({
        status: IssueStatuses.Done,
        statusChanges: [moved(noon(5), IssueStatuses.Todo, IssueStatuses.Done)],
        blockEvents: [blocked(noon(4))],
      });

      expect(history.blockedDaysIn(WHOLE_SPRINT, calendar)).toBe(2);
    });

    it('counts again when a blocked issue leaves Done', () => {
      const history = aHistory({
        status: IssueStatuses.Todo,
        statusChanges: [
          moved(noon(5), IssueStatuses.Todo, IssueStatuses.Done),
          moved(noon(14), IssueStatuses.Done, IssueStatuses.Todo),
        ],
        blockEvents: [blocked(noon(4))],
      });

      // 4, 5, 14 and 15 January.
      expect(history.blockedDaysIn(WHOLE_SPRINT, calendar)).toBe(4);
    });
  });

  describe('time in the sprint', () => {
    const inWorkAndBlockedSince = (at: Date) =>
      aHistory({
        status: IssueStatuses.InProgress,
        statusChanges: [moved(at, IssueStatuses.Todo, IssueStatuses.InProgress)],
        blockEvents: [blocked(at)],
      });

    it('counts both numbers from the day an issue was added', () => {
      const history = inWorkAndBlockedSince(noon(4));
      const stays = [{ from: noon(11), to: COMPLETION }];

      expect(history.longestStallIn(stays, calendar)?.days).toBe(4);
      expect(history.blockedDaysIn(stays, calendar)).toBe(5);
    });

    it('adds up the blocked days of two stays and takes the longest stall of one', () => {
      const history = inWorkAndBlockedSince(noon(4));
      const stays = [
        { from: START, to: noon(6) },
        { from: noon(14), to: COMPLETION },
      ];

      expect(history.longestStallIn(stays, calendar)).toBeNull();
      expect(history.blockedDaysIn(stays, calendar)).toBe(5);
    });

    it('takes nothing from what happened after the completion', () => {
      const history = aHistory({
        status: IssueStatuses.InProgress,
        statusChanges: [moved(noon(11), IssueStatuses.Todo, IssueStatuses.InProgress)],
        blockEvents: [blocked(noon(20))],
      });

      expect(history.longestStallIn(WHOLE_SPRINT, calendar)?.days).toBe(4);
      expect(history.blockedDaysIn(WHOLE_SPRINT, calendar)).toBe(0);
    });

    it('cuts a stay and a block that the completion ends to nothing when they have no length', () => {
      const history = inWorkAndBlockedSince(noon(4));
      const stays = [{ from: COMPLETION, to: COMPLETION }];

      expect(history.longestStallIn(stays, calendar)).toBeNull();
      expect(history.blockedDaysIn(stays, calendar)).toBe(0);
    });
  });

  describe('calendar', () => {
    it('takes the day of an event in the time zone of the organization', () => {
      // 00:30 of 6 January in Moscow.
      const history = aHistory({
        blockEvents: [blocked(new Date('2027-01-05T21:30:00Z')), unblocked(noon(6))],
      });

      expect(history.blockedDaysIn(WHOLE_SPRINT, calendar)).toBe(1);
    });

    it('counts the working days of the calendar that it is read with', () => {
      const history = aHistory({ blockEvents: [blocked(noon(8)), unblocked(noon(11))] });
      const withSaturday = new WorkingCalendar(
        'Europe/Moscow',
        WorkingDays.fromDays([1, 2, 3, 4, 5, 6]),
      );

      expect(history.blockedDaysIn(WHOLE_SPRINT, calendar)).toBe(2);
      expect(history.blockedDaysIn(WHOLE_SPRINT, withSaturday)).toBe(3);
    });
  });
});
