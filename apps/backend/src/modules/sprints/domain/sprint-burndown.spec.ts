import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { BurndownPeriod } from './burndown-period.js';
import {
  type BurndownIssue,
  BurndownUnits,
  DoneHistory,
  SprintBurndown,
} from './sprint-burndown.js';
import { SprintPeriod } from './sprint-period.js';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChange,
} from './sprint-scope-change.js';

/** Moments are given in the time of the organization, Europe/Moscow. */
const moscow = (time: string): Date => new Date(`${time}+03:00`);

/** A change of the status of an issue between done and not done. */
const done = (time: string) => ({ at: moscow(time), wasDone: false, isDone: true });
const reopened = (time: string) => ({ at: moscow(time), wasDone: true, isDone: false });

interface AnIssueOptions {
  committed?: boolean;
  points?: number | null;
  /** The status of the issue now. */
  isDone?: boolean;
  changes?: { at: Date; wasDone: boolean; isDone: boolean }[];
}

function anIssue(issueId: string, options: AnIssueOptions = {}): BurndownIssue {
  const changes = options.changes ?? [];
  return {
    issueId,
    committed: options.committed ?? true,
    pointsAtAdd: options.points === undefined ? 5 : options.points,
    history: new DoneHistory(options.isDone ?? changes.at(-1)?.isDone ?? false, changes),
  };
}

/** The commitment of «Спринт 1»: 20 SP, and no issue is done. */
function theCommitment(tkt1: AnIssueOptions = {}): BurndownIssue[] {
  return [
    anIssue('TKT-1', { points: 5, ...tkt1 }),
    anIssue('TKT-2', { points: 2 }),
    anIssue('TKT-3', { points: 13 }),
  ];
}

const entry = (issueId: string, time: string) => ({
  id: `change-${issueId}-${time}`,
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId,
  actorId: 'user-1',
  occurredAt: moscow(time),
});

const added = (issueId: string, time: string, points: number | null = 3) =>
  IssueAddedToSprint.of(entry(issueId, time), points);
const removed = (issueId: string, time: string, points: number | null = 5) =>
  IssueRemovedFromSprint.of(entry(issueId, time), points);
const estimated = (issueId: string, time: string, from: number | null, to: number | null) =>
  IssueEstimateChangedInSprint.of(entry(issueId, time), from, to);

/** An issue that joined the sprint after the start. */
const aLateIssue = (issueId: string, options: AnIssueOptions = {}) =>
  anIssue(issueId, { ...options, committed: false, points: null });

interface ABurndownOptions {
  issues?: BurndownIssue[];
  changes?: SprintScopeChange[];
  startedAt?: string;
  completedAt?: string | null;
  now?: string;
}

/** The burndown of «Спринт 1»: 4 to 17 January 2027, started on its first day at 10:00. */
function aBurndown(options: ABurndownOptions = {}): SprintBurndown {
  return SprintBurndown.of({
    period: BurndownPeriod.of({
      period: new SprintPeriod(CalendarDate.parse('2027-01-04'), CalendarDate.parse('2027-01-17')),
      calendar: new WorkingCalendar('Europe/Moscow', WorkingDays.default()),
      startedAt: moscow(options.startedAt ?? '2027-01-04T10:00'),
      completedAt: options.completedAt ? moscow(options.completedAt) : null,
      now: moscow(options.now ?? '2027-01-04T12:00'),
    }),
    issues: options.issues ?? theCommitment(),
    changes: options.changes ?? [],
  });
}

/** The remaining work of the days from 4 January on, one value per day. */
const remaining = (burndown: SprintBurndown) => burndown.days.map((day) => day.remaining);

const firstDays = (burndown: SprintBurndown, count: number) => remaining(burndown).slice(0, count);

describe('SprintBurndown', () => {
  it('has the commitment as the remaining work on the first day and nothing for later days', () => {
    const burndown = aBurndown({ now: '2027-01-04T12:00' });

    expect(burndown.committed).toBe(20);
    expect(burndown.start.date.toString()).toBe('2027-01-04');
    expect(burndown.start.remaining).toBe(20);
    expect(burndown.today?.toString()).toBe('2027-01-04');
    expect(remaining(burndown)).toEqual([20, ...Array<null>(13).fill(null)]);
    expect(burndown.days[0]?.ideal).toBe(18);
  });

  it('keeps the remaining work when an issue is done and reopened on the same day', () => {
    const burndown = aBurndown({
      issues: theCommitment({ changes: [done('2027-01-05T12:00'), reopened('2027-01-05T15:00')] }),
      now: '2027-01-06T12:00',
    });

    expect(firstDays(burndown, 3)).toEqual([20, 20, 20]);
  });

  it('raises the remaining work on the day an issue is reopened', () => {
    const burndown = aBurndown({
      issues: theCommitment({ changes: [done('2027-01-05T12:00'), reopened('2027-01-06T12:00')] }),
      now: '2027-01-07T12:00',
    });

    expect(firstDays(burndown, 4)).toEqual([20, 15, 20, 20]);
  });

  it('ends a day at midnight of the time zone of the organization', () => {
    // 00:30 on 6 January in Moscow is still 5 January in UTC.
    const burndown = aBurndown({
      issues: theCommitment({ changes: [done('2027-01-06T00:30')] }),
      now: '2027-01-07T12:00',
    });

    expect(firstDays(burndown, 4)).toEqual([20, 20, 15, 15]);
  });

  it('commits an issue that was done before the start but does not count it as remaining', () => {
    const burndown = aBurndown({
      issues: theCommitment({ changes: [done('2027-01-04T09:00')] }),
    });

    expect(burndown.committed).toBe(20);
    expect(burndown.start.remaining).toBe(15);
    expect(remaining(burndown)[0]).toBe(15);
  });

  it('takes the remaining work at the start at the moment of the start', () => {
    const burndown = aBurndown({
      issues: theCommitment({ changes: [done('2027-01-04T11:00')] }),
    });

    expect(burndown.start.remaining).toBe(20);
    expect(remaining(burndown)[0]).toBe(15);
  });

  it('gives a day off its own remaining work', () => {
    const burndown = aBurndown({ now: '2027-01-09T12:00' });

    expect(burndown.days[5]?.working).toBe(false);
    expect(burndown.days[5]?.remaining).toBe(20);
  });

  it('takes the status before the first record from the previous value of that record', () => {
    // The issue was done before the history of issues existed.
    const burndown = aBurndown({
      issues: theCommitment({ changes: [reopened('2027-01-06T12:00')] }),
      now: '2027-01-07T12:00',
    });

    expect(burndown.start.remaining).toBe(15);
    expect(firstDays(burndown, 4)).toEqual([15, 15, 20, 20]);
  });

  it('takes the current status of an issue without status records', () => {
    const burndown = aBurndown({
      issues: theCommitment({ isDone: true }),
      now: '2027-01-05T12:00',
    });

    expect(burndown.start.remaining).toBe(15);
    expect(firstDays(burndown, 2)).toEqual([15, 15]);
  });

  it('leaves the days before a late start without remaining work', () => {
    const burndown = aBurndown({ startedAt: '2027-01-06T10:00', now: '2027-01-06T12:00' });

    expect(burndown.start.date.toString()).toBe('2027-01-06');
    expect(firstDays(burndown, 4)).toEqual([null, null, 20, null]);
  });

  it('follows a week of work: done, scope added, reopened and done on a day off', () => {
    const burndown = aBurndown({
      issues: [
        anIssue('TKT-1', {
          points: 5,
          changes: [done('2027-01-05T12:00'), reopened('2027-01-08T12:00')],
        }),
        anIssue('TKT-2', { points: 2, changes: [done('2027-01-09T12:00')] }),
        anIssue('TKT-3', { points: 13 }),
        aLateIssue('TKT-4'),
      ],
      changes: [added('TKT-4', '2027-01-07T12:00')],
      now: '2027-01-11T10:00',
    });

    expect(burndown.committed).toBe(20);
    expect(burndown.start.remaining).toBe(20);
    expect(burndown.days).toHaveLength(14);
    expect(firstDays(burndown, 8)).toEqual([20, 15, 15, 18, 23, 21, 21, 21]);
    expect(remaining(burndown).slice(8)).toEqual(Array<null>(6).fill(null));
  });

  it('applies a new estimate from the day of the change', () => {
    const burndown = aBurndown({
      changes: [estimated('TKT-2', '2027-01-06T12:00', 2, 5)],
      now: '2027-01-07T12:00',
    });

    expect(firstDays(burndown, 3)).toEqual([20, 20, 23]);
    expect(burndown.committed).toBe(20);
  });

  it('brings a removed issue back with the estimate of the new addition', () => {
    // The log is given newest first, as the repository returns it.
    const burndown = aBurndown({
      changes: [added('TKT-1', '2027-01-07T12:00', 8), removed('TKT-1', '2027-01-05T12:00', 5)],
      now: '2027-01-08T12:00',
    });

    expect(firstDays(burndown, 5)).toEqual([20, 15, 15, 23, 23]);
  });

  it('does not add a done issue to the remaining work but names its addition', () => {
    const burndown = aBurndown({
      issues: [...theCommitment(), aLateIssue('TKT-5', { isDone: true })],
      changes: [added('TKT-5', '2027-01-06T12:00', 3)],
      now: '2027-01-07T12:00',
    });

    expect(firstDays(burndown, 4)).toEqual([20, 20, 20, 20]);
    expect(burndown.scopeChanges.map(({ change }) => change.issueId)).toEqual(['TKT-5']);
  });

  it('treats a deleted issue as removed from the sprint', () => {
    // The log records the deletion of an issue as its removal.
    const burndown = aBurndown({
      changes: [removed('TKT-1', '2027-01-05T12:00')],
      now: '2027-01-06T12:00',
    });

    expect(firstDays(burndown, 3)).toEqual([20, 15, 15]);
  });

  it('keeps the ideal line on the commitment when the scope grows', () => {
    const burndown = aBurndown({
      issues: [...theCommitment(), aLateIssue('TKT-4')],
      changes: [added('TKT-4', '2027-01-07T12:00')],
      now: '2027-01-08T12:00',
    });

    expect(burndown.days.slice(3, 5).map((day) => day.ideal)).toEqual([12, 10]);
  });

  it('names the day of each scope change in the time zone of the organization, oldest first', () => {
    // 00:30 on 7 January in Moscow is still 6 January in UTC.
    const burndown = aBurndown({
      issues: [...theCommitment(), aLateIssue('TKT-4')],
      changes: [added('TKT-4', '2027-01-07T00:30'), removed('TKT-1', '2027-01-05T12:00')],
      now: '2027-01-08T12:00',
    });

    expect(
      burndown.scopeChanges.map(({ date, change }) => [date.toString(), change.issueId]),
    ).toEqual([
      ['2027-01-05', 'TKT-1'],
      ['2027-01-07', 'TKT-4'],
    ]);
  });

  it('ends the remaining work of a sprint completed early on the completion day', () => {
    const burndown = aBurndown({
      issues: [
        anIssue('TKT-1', { points: 5, changes: [done('2027-01-05T12:00')] }),
        anIssue('TKT-2', { points: 2, changes: [done('2027-01-05T12:00')] }),
        anIssue('TKT-3', { points: 13 }),
      ],
      completedAt: '2027-01-14T18:00',
      now: '2027-01-20T12:00',
    });

    // The open TKT-3 is carried over at the completion and stays in the last value.
    expect(remaining(burndown).slice(10)).toEqual([13, null, null, null]);
    expect(burndown.days.at(-1)?.date.toString()).toBe('2027-01-17');
    expect(burndown.days.at(-1)?.ideal).toBe(0);
    expect(burndown.today).toBeNull();
  });

  it('ends the remaining work of a sprint completed late on the completion day', () => {
    const burndown = aBurndown({ completedAt: '2027-01-19T12:00', now: '2027-01-25T12:00' });

    expect(burndown.days.at(-1)?.date.toString()).toBe('2027-01-19');
    expect(burndown.days.at(-1)?.remaining).toBe(20);
    expect(burndown.today).toBeNull();
  });

  it('keeps the remaining work of an overdue active sprint up to today', () => {
    const burndown = aBurndown({ now: '2027-01-19T12:00' });

    expect(burndown.days.at(-1)?.date.toString()).toBe('2027-01-19');
    expect(burndown.days.at(-1)?.remaining).toBe(20);
    expect(burndown.today?.toString()).toBe('2027-01-19');
    expect(burndown.days.slice(-2).map((day) => [day.date.toString(), day.ideal])).toEqual([
      ['2027-01-18', 0],
      ['2027-01-19', 0],
    ]);
  });

  it('does not change when issues change after the completion, even on the completion day', () => {
    const burndown = aBurndown({
      issues: [
        anIssue('TKT-1', {
          points: 5,
          changes: [done('2027-01-05T12:00'), reopened('2027-01-15T19:00')],
        }),
        anIssue('TKT-2', { points: 2 }),
        anIssue('TKT-3', { points: 13 }),
      ],
      // The scope log is closed at the completion, so a later estimate of TKT-3 is not in it.
      completedAt: '2027-01-15T18:00',
      now: '2027-01-19T12:00',
    });

    expect(burndown.days[11]?.remaining).toBe(15);
  });

  it('does not count a status change made after the completion, but still reads the status before it', () => {
    // The only record of TKT-1 was made after the completion: it tells that the issue was done.
    const burndown = aBurndown({
      issues: theCommitment({ changes: [reopened('2027-01-15T19:00')] }),
      completedAt: '2027-01-15T18:00',
      now: '2027-01-19T12:00',
    });

    expect(burndown.days[11]?.remaining).toBe(15);
  });

  it('counts issues when no issue of the sprint has an estimate', () => {
    const burndown = aBurndown({
      issues: [
        anIssue('TKT-1', { points: null, changes: [done('2027-01-05T12:00')] }),
        anIssue('TKT-2', { points: null }),
        anIssue('TKT-3', { points: null }),
      ],
      now: '2027-01-06T12:00',
    });

    expect(burndown.unit).toBe(BurndownUnits.Issues);
    expect(burndown.committed).toBe(3);
    expect(burndown.start.remaining).toBe(3);
    expect(firstDays(burndown, 3)).toEqual([3, 2, 2]);
    expect(burndown.days[0]?.ideal).toBe(2.7);
  });

  it('counts story points once an issue gets an estimate after the start', () => {
    const burndown = aBurndown({
      issues: [anIssue('TKT-1', { points: null })],
      changes: [estimated('TKT-1', '2027-01-06T12:00', null, 5)],
      now: '2027-01-06T13:00',
    });

    expect(burndown.unit).toBe(BurndownUnits.Points);
    expect(burndown.committed).toBe(0);
    expect(firstDays(burndown, 3)).toEqual([0, 0, 5]);
    expect(burndown.unestimatedIssues).toBe(0);
  });

  it('counts an issue without an estimate as 0 story points and reports how many there are', () => {
    const burndown = aBurndown({
      issues: [...theCommitment(), aLateIssue('TKT-6')],
      changes: [added('TKT-6', '2027-01-06T12:00', null)],
      now: '2027-01-07T12:00',
    });

    expect(burndown.unit).toBe(BurndownUnits.Points);
    expect(firstDays(burndown, 3)).toEqual([20, 20, 20]);
    expect(burndown.unestimatedIssues).toBe(1);
  });

  it('counts issues when the sprint has no issues at the last moment', () => {
    const burndown = aBurndown({
      issues: [anIssue('TKT-1', { points: 5 })],
      changes: [removed('TKT-1', '2027-01-05T12:00')],
      now: '2027-01-06T12:00',
    });

    expect(burndown.unit).toBe(BurndownUnits.Issues);
    expect(burndown.committed).toBe(1);
    expect(firstDays(burndown, 3)).toEqual([1, 0, 0]);
    expect(burndown.unestimatedIssues).toBe(0);
  });

  it('chooses the unit of a completed sprint by its scope at the completion', () => {
    const burndown = aBurndown({
      issues: [anIssue('TKT-1', { points: null })],
      // An entry after the completion is not a part of the sprint.
      changes: [estimated('TKT-1', '2027-01-15T19:00', null, 5)],
      completedAt: '2027-01-15T18:00',
      now: '2027-01-19T12:00',
    });

    expect(burndown.unit).toBe(BurndownUnits.Issues);
    expect(burndown.unestimatedIssues).toBe(1);
  });
});
