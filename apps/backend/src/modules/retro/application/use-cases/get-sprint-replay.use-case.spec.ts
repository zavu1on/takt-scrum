import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import {
  RetroSprintNotCompletedError,
  RetroSprintNotFoundError,
} from '../../domain/retro.errors.js';
import { RetroSprint } from '../../domain/retro-sprint.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryReplayCardiogram } from '../../testing/in-memory-replay-cardiogram.js';
import { InMemoryReplayConfidence } from '../../testing/in-memory-replay-confidence.js';
import { InMemoryReplayIssues } from '../../testing/in-memory-replay-issues.js';
import { InMemoryReplaySprints } from '../../testing/in-memory-replay-sprints.js';
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { GetSprintReplayUseCase } from './get-sprint-replay.use-case.js';

const COMMAND = {
  organizationId: 'org-1',
  membershipId: 'membership-1',
  projectId: 'project-1',
  sprintNumber: 1,
};

const FACTS = {
  period: { start: CalendarDate.parse('2027-01-04'), end: CalendarDate.parse('2027-01-17') },
  startedAt: new Date('2027-01-04T07:00:00Z'),
  // Saturday 16 January in Moscow, still Friday in UTC.
  completedAt: new Date('2027-01-15T22:00:00Z'),
  finalPulse: { score: 76, zone: 'skip' },
};

const STAYS = [{ issueId: 'issue-1', from: FACTS.startedAt, to: FACTS.completedAt }];

const DAYS = [{ date: CalendarDate.parse('2027-01-16'), score: 76, zone: 'skip' }];

describe('GetSprintReplayUseCase', () => {
  let retroSprints: InMemoryRetroSprints;
  let sprints: InMemoryReplaySprints;
  let cardiogram: InMemoryReplayCardiogram;
  let confidence: InMemoryReplayConfidence;
  let issues: InMemoryReplayIssues;
  let getReplay: GetSprintReplayUseCase;

  beforeEach(() => {
    retroSprints = new InMemoryRetroSprints();
    sprints = new InMemoryReplaySprints();
    cardiogram = new InMemoryReplayCardiogram();
    confidence = new InMemoryReplayConfidence();
    issues = new InMemoryReplayIssues(2);
    getReplay = new GetSprintReplayUseCase(
      retroSprints,
      new InMemoryOrganizationCalendar('Europe/Moscow'),
      sprints,
      cardiogram,
      confidence,
      issues,
    );
  });

  const addSprint = (isCompleted = true) => {
    retroSprints.add('project-1', new RetroSprint('sprint-1', 1, 'Спринт 1', isCompleted));
    sprints.add('sprint-1', { ...FACTS, stays: STAYS });
  };

  it('gives the completion day of the organization and the cardiogram of the sprint', async () => {
    addSprint();
    cardiogram.set('sprint-1', { days: DAYS });

    const replay = await getReplay.execute(COMMAND);

    expect(replay.completedOn.toString()).toBe('2027-01-16');
    expect(replay.cardiogram).toEqual({ days: DAYS });
    expect(cardiogram.requests).toMatchObject([{ sprintId: 'sprint-1', ...FACTS }]);
  });

  it('gives the confidence trend up to the completion day of the organization', async () => {
    addSprint();
    const trend = [{ date: CalendarDate.parse('2027-01-16'), averageConfidence: 4 }];
    confidence.set('sprint-1', trend);

    const replay = await getReplay.execute(COMMAND);

    expect(replay.confidenceTrend).toEqual(trend);
    expect(confidence.requests).toMatchObject([
      { sprintId: 'sprint-1', completedOn: CalendarDate.parse('2027-01-16') },
    ]);
  });

  it('gives empty lists with the limit of quiet days for stalled issues', async () => {
    addSprint();

    const replay = await getReplay.execute(COMMAND);

    expect(replay.stalled).toEqual({ quietDays: 2, total: 0, issues: [] });
    expect(replay.blocked).toEqual({ total: 0, issues: [] });
  });

  it('gives the stalled and the blocked issues of the times in which they were in the sprint', async () => {
    addSprint();
    const stalled = {
      total: 1,
      issues: [
        { number: 1, title: 'Форма входа', deleted: false, aging: { days: 6, level: 'high' } },
      ],
    };
    const blocked = {
      total: 1,
      issues: [{ number: 2, title: 'Описать API', deleted: false, days: 3 }],
    };
    issues.set({ stalled, blocked });

    const replay = await getReplay.execute(COMMAND);

    expect(replay.stalled).toEqual({ quietDays: 2, ...stalled });
    expect(replay.blocked).toEqual(blocked);
    expect(issues.requests).toMatchObject([{ projectId: 'project-1', stays: STAYS }]);
  });

  it('refuses a planned or an active sprint', async () => {
    addSprint(false);

    await expect(getReplay.execute(COMMAND)).rejects.toThrow(RetroSprintNotCompletedError);
  });

  it('refuses a number that no sprint of the project has', async () => {
    addSprint();

    await expect(getReplay.execute({ ...COMMAND, sprintNumber: 99 })).rejects.toThrow(
      RetroSprintNotFoundError,
    );
  });
});
