import { describe, expect, it } from 'vitest';
import { aSprint } from '../testing/sprint.factory.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintGoal } from './sprint-goal.js';
import { SprintName } from './sprint-name.js';
import { SprintPeriod } from './sprint-period.js';
import { SprintPulseReading, SprintPulseZones } from './sprint-pulse-reading.js';
import { SprintStatuses } from './sprint-statuses.js';
import { Sprint } from './sprint.js';
import {
  ActiveSprintExistsError,
  SprintHasNoIssuesError,
  SprintNotActiveError,
  SprintNotPlannedError,
} from './sprints.errors.js';

describe('Sprint', () => {
  it('is planned when it is created', () => {
    const period = new SprintPeriod(
      CalendarDate.parse('2027-01-04'),
      CalendarDate.parse('2027-01-17'),
    );
    const sprint = Sprint.plan({
      id: 'sprint-1',
      organizationId: 'org-1',
      projectId: 'project-1',
      number: 1,
      name: SprintName.of('Спринт 1'),
      period,
    });
    expect(sprint.status).toBe(SprintStatuses.Planned);
    expect(sprint.number).toBe(1);
    expect(sprint.name.value).toBe('Спринт 1');
    expect(sprint.period.start.toString()).toBe('2027-01-04');
    expect(sprint.period.end.toString()).toBe('2027-01-17');
    expect(sprint.goal).toBeNull();
    expect(sprint.startedAt).toBeNull();
    expect(sprint.committedPoints).toBeNull();
  });

  it('restores a stored sprint without checking the creation rules', () => {
    const sprint = aSprint({ status: SprintStatuses.Completed, name: ' ' });
    expect(sprint.status).toBe(SprintStatuses.Completed);
    expect(sprint.name.value).toBe(' ');
  });

  describe('start', () => {
    const at = new Date('2027-01-05T08:00:00.000Z');
    const goal = SprintGoal.create('Ship the board');
    const period = new SprintPeriod(
      CalendarDate.parse('2027-01-05'),
      CalendarDate.parse('2027-01-18'),
    );
    const issues = [
      { issueId: 'a', storyPoints: 5 },
      { issueId: 'b', storyPoints: 3 },
    ];
    const input = { goal, period, issues, projectHasActiveSprint: false, at };

    it('becomes active with the goal, the new period, the start time and the committed points', () => {
      const sprint = aSprint();
      const commitment = sprint.start(input);
      expect(sprint.status).toBe(SprintStatuses.Active);
      expect(sprint.goal?.value).toBe('Ship the board');
      expect(sprint.period.start.toString()).toBe('2027-01-05');
      expect(sprint.period.end.toString()).toBe('2027-01-18');
      expect(sprint.startedAt).toEqual(at);
      expect(sprint.committedPoints).toBe(8);
      expect(commitment.points).toBe(8);
    });

    it('does not start an active sprint again', () => {
      const sprint = aSprint({ status: SprintStatuses.Active });
      expect(() => sprint.start(input)).toThrow(SprintNotPlannedError);
      expect(sprint.status).toBe(SprintStatuses.Active);
      expect(sprint.goal).toBeNull();
    });

    it('does not start a completed sprint', () => {
      const sprint = aSprint({ status: SprintStatuses.Completed });
      expect(() => sprint.start(input)).toThrow(SprintNotPlannedError);
      expect(sprint.status).toBe(SprintStatuses.Completed);
    });

    it('does not start a sprint while another sprint in the project is active', () => {
      const sprint = aSprint();
      expect(() => sprint.start({ ...input, projectHasActiveSprint: true })).toThrow(
        ActiveSprintExistsError,
      );
      expect(sprint.status).toBe(SprintStatuses.Planned);
      expect(sprint.goal).toBeNull();
      expect(sprint.period.start.toString()).toBe('2027-01-04');
      expect(sprint.startedAt).toBeNull();
      expect(sprint.committedPoints).toBeNull();
    });

    it('does not start a sprint without issues', () => {
      const sprint = aSprint();
      expect(() => sprint.start({ ...input, issues: [] })).toThrow(SprintHasNoIssuesError);
      expect(sprint.status).toBe(SprintStatuses.Planned);
      expect(sprint.committedPoints).toBeNull();
    });

    it('reports the active sprint before the empty sprint', () => {
      expect(() => aSprint().start({ ...input, issues: [], projectHasActiveSprint: true })).toThrow(
        ActiveSprintExistsError,
      );
    });
  });

  describe('complete', () => {
    const at = new Date('2027-01-11T09:30:00.000Z');
    const pulse = SprintPulseReading.of(76, SprintPulseZones.Skip);
    const anActiveSprint = () =>
      aSprint({ status: SprintStatuses.Active, goal: 'Ship the board', committedPoints: 8 });
    const anIssue = (issueId: string, storyPoints: number | null, done: boolean) => ({
      issueId,
      storyPoints,
      done,
    });

    it('becomes completed at the given time and keeps its dates, goal and commitment', () => {
      const sprint = anActiveSprint();
      sprint.complete({ issues: [anIssue('a', 8, true)], pulse, at });
      expect(sprint.status).toBe(SprintStatuses.Completed);
      expect(sprint.completedAt).toEqual(at);
      expect(sprint.period.start.toString()).toBe('2027-01-04');
      expect(sprint.period.end.toString()).toBe('2027-01-17');
      expect(sprint.goal?.value).toBe('Ship the board');
      expect(sprint.committedPoints).toBe(8);
    });

    it('keeps the Pulse of the moment of the completion', () => {
      const sprint = anActiveSprint();
      expect(sprint.finalPulse).toBeNull();
      sprint.complete({ issues: [anIssue('a', 5, true)], pulse, at });
      expect(sprint.finalPulse).toMatchObject({ score: 76, zone: 'skip' });
    });

    it('counts the points of the done issues only', () => {
      const sprint = anActiveSprint();
      const completion = sprint.complete({
        issues: [anIssue('a', 5, true), anIssue('b', 3, false)],
        pulse,
        at,
      });
      expect(completion.points).toBe(5);
      expect(sprint.completedPoints).toBe(5);
    });

    it('lists the done and the open issues in their given order', () => {
      const completion = anActiveSprint().complete({
        issues: [
          anIssue('c', 1, false),
          anIssue('a', 5, true),
          anIssue('b', 3, false),
          anIssue('d', 2, true),
        ],
        pulse,
        at,
      });
      expect(completion.doneIssueIds).toEqual(['a', 'd']);
      expect(completion.openIssueIds).toEqual(['c', 'b']);
    });

    it('counts an issue that was added after the start, above the commitment', () => {
      const sprint = aSprint({ status: SprintStatuses.Active, committedPoints: 5 });
      sprint.complete({ issues: [anIssue('a', 5, true), anIssue('b', 3, true)], pulse, at });
      expect(sprint.completedPoints).toBe(8);
      expect(sprint.committedPoints).toBe(5);
    });

    it('counts a done issue without an estimate as 0 points', () => {
      const sprint = anActiveSprint();
      sprint.complete({ issues: [anIssue('a', 5, true), anIssue('b', null, true)], pulse, at });
      expect(sprint.completedPoints).toBe(5);
    });

    it('completes a sprint without issues with 0 points', () => {
      const sprint = anActiveSprint();
      const completion = sprint.complete({ issues: [], pulse, at });
      expect(sprint.status).toBe(SprintStatuses.Completed);
      expect(sprint.completedPoints).toBe(0);
      expect(completion.doneIssueIds).toEqual([]);
      expect(completion.openIssueIds).toEqual([]);
    });

    it('does not complete a planned sprint', () => {
      const sprint = aSprint({ status: SprintStatuses.Planned });
      expect(() => sprint.complete({ issues: [anIssue('a', 5, true)], pulse, at })).toThrow(
        SprintNotActiveError,
      );
      expect(sprint.status).toBe(SprintStatuses.Planned);
      expect(sprint.completedPoints).toBeNull();
      expect(sprint.completedAt).toBeNull();
      expect(sprint.finalPulse).toBeNull();
    });

    it('does not complete a completed sprint again', () => {
      const completedAt = new Date('2027-01-10T12:00:00.000Z');
      const sprint = aSprint({
        status: SprintStatuses.Completed,
        completedPoints: 5,
        completedAt,
        finalPulse: SprintPulseReading.of(100, SprintPulseZones.Steady),
      });
      expect(() => sprint.complete({ issues: [anIssue('a', 8, true)], pulse, at })).toThrow(
        SprintNotActiveError,
      );
      expect(sprint.completedPoints).toBe(5);
      expect(sprint.completedAt).toEqual(completedAt);
      expect(sprint.finalPulse).toMatchObject({ score: 100 });
    });
  });

  describe('scope', () => {
    it('accepts scope changes while the sprint is active', () => {
      expect(() => aSprint({ status: SprintStatuses.Active }).assertScopeOpen()).not.toThrow();
    });

    it('does not accept scope changes while the sprint is planned', () => {
      expect(() => aSprint({ status: SprintStatuses.Planned }).assertScopeOpen()).toThrow(
        SprintNotActiveError,
      );
    });

    it('does not accept scope changes after the sprint is completed', () => {
      expect(() => aSprint({ status: SprintStatuses.Completed }).assertScopeOpen()).toThrow(
        SprintNotActiveError,
      );
    });
  });
});
