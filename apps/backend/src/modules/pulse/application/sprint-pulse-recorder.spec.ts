import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { PulseConfig } from '../domain/pulse-config.js';
import { PulseIssueStatuses } from '../domain/pulse-issue.js';
import { InMemoryPulseCheckIns } from '../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../testing/in-memory-pulse-participants.js';
import { InMemoryPulseSprints } from '../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../testing/in-memory-saved-pulses.js';
import { aPulseIssue } from '../testing/pulse.factory.js';
import { SprintPulseMeter } from './sprint-pulse-meter.js';
import { SprintPulseRecorder } from './sprint-pulse-recorder.js';

const day = (text: string) => CalendarDate.parse(text);
const MONDAY = day('2027-01-11');

/** The active "Sprint 1" with one of two issues of 5 SP done and the other in progress: 100. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const issues = new InMemoryPulseIssues();
  const saved = new InMemorySavedPulses();
  const config = PulseConfig.default();
  const sprint = {
    id: 'sprint-1',
    isActive: true,
    period: { start: day('2027-01-04'), end: day('2027-01-17') },
    committedPoints: 10,
    startedAt: new Date('2027-01-04T07:00:00Z'),
  };
  sprints.add('project-tkt', sprint, { log: [], committedIssueCount: 2 });
  const done = aPulseIssue({ storyPoints: 5, status: PulseIssueStatuses.Done });
  const open = aPulseIssue({ storyPoints: 5, status: PulseIssueStatuses.InProgress });
  issues.put(sprint.id, [done, open]);
  const recorder = new SprintPulseRecorder(
    sprints,
    new SprintPulseMeter(
      sprints,
      issues,
      new InMemoryPulseCheckIns(),
      new InMemoryPulseParticipants(),
      config,
    ),
    saved,
    config,
  );
  const measurement = {
    organizationId: 'org-1',
    projectId: 'project-tkt',
    projectKey: 'TKT',
    sprint,
    calendar: new WorkingCalendar('Europe/Moscow', WorkingDays.default()),
    today: MONDAY,
  };

  /** Blocks the open issue and records the change, as a commit and its event do. */
  const block = async () => {
    issues.put(sprint.id, [done, { ...open, blocked: true }]);
    await saved.markChanged('org-1', sprint.id);
  };
  /** Runs `action` after the calculation has read the issues and before it is saved. */
  const duringTheCalculation = (action: () => Promise<void>) => {
    const list = issues.list.bind(issues);
    issues.list = async (request) => {
      const read = await list(request);
      issues.list = list;
      await action();
      return read;
    };
  };

  return { recorder, sprints, sprint, saved, measurement, block, duringTheCalculation };
}

describe('SprintPulseRecorder', () => {
  it('measures again after a change that happened during the calculation', async () => {
    const { recorder, measurement, block, duringTheCalculation } = setUp();
    await recorder.record(measurement);
    duringTheCalculation(block);

    const during = await recorder.record(measurement);
    const after = await recorder.read(measurement);

    expect(during?.calculation.score).toBe(100);
    expect(after?.calculation.score).toBe(76);
  });

  it('measures again after a change during the very first calculation', async () => {
    const { recorder, measurement, block, duringTheCalculation } = setUp();
    duringTheCalculation(block);

    await recorder.record(measurement);

    expect((await recorder.read(measurement))?.calculation.score).toBe(76);
  });

  it('keeps the later calculation when an earlier one finishes last', async () => {
    const { recorder, saved, measurement, block, duringTheCalculation } = setUp();
    duringTheCalculation(async () => {
      await block();
      await recorder.record(measurement);
    });

    await recorder.record(measurement);

    const kept = (await saved.find(['sprint-1'])).get('sprint-1');
    expect(kept?.calculation?.score).toBe(76);
  });

  it('saves and returns nothing for a sprint that is completed during the calculation', async () => {
    const { recorder, sprints, sprint, saved, measurement, duringTheCalculation } = setUp();
    duringTheCalculation(async () => sprints.add('project-tkt', { ...sprint, isActive: false }));

    expect(await recorder.record(measurement)).toBeNull();
    expect(await saved.find(['sprint-1'])).toEqual(new Map());
  });
});
