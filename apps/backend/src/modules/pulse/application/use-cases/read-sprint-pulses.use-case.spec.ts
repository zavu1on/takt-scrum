import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseIssueStatuses } from '../../domain/pulse-issue.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseCheckIns } from '../../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../../testing/in-memory-pulse-participants.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../../testing/in-memory-saved-pulses.js';
import { aPulseIssue } from '../../testing/pulse.factory.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';
import { ImmediateUnitOfWork } from '../../../issues/testing/immediate-unit-of-work.js';
import { ArrhythmiaHandlers } from '../arrhythmia-handlers.js';
import { SprintPulseRecorder } from '../sprint-pulse-recorder.js';
import { ReadSprintPulsesUseCase } from './read-sprint-pulses.use-case.js';

const day = (text: string) => CalendarDate.parse(text);

/** Two active sprints from 4 to 17 January, read on Monday 11 January: 79 and 100. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const issues = new InMemoryPulseIssues();
  const saved = new InMemorySavedPulses();
  const config = PulseConfig.default();
  const sprint = {
    id: 'tkt-1',
    isActive: true,
    period: { start: day('2027-01-04'), end: day('2027-01-17') },
    committedPoints: 20,
    startedAt: new Date('2027-01-04T07:00:00Z'),
  };
  const scope = { log: [], committedIssueCount: 2 };
  sprints.add('project-tkt', sprint, scope);
  sprints.add('project-web', { ...sprint, id: 'web-4' }, scope);
  /** `done` of the 20 SP of the sprint are done. */
  const progress = (sprintId: string, done: number) =>
    issues.put(sprintId, [
      aPulseIssue({ storyPoints: done, status: PulseIssueStatuses.Done }),
      aPulseIssue({ storyPoints: 20 - done }),
    ]);
  progress('tkt-1', 7);
  progress('web-4', 10);
  const useCase = new ReadSprintPulsesUseCase(
    sprints,
    saved,
    new SprintPulseRecorder(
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
      new ImmediateUnitOfWork(),
      new ArrhythmiaHandlers(),
      new FixedClock(new Date('2027-01-11T09:00:00Z')),
    ),
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    new FixedClock(new Date('2027-01-11T07:00:00Z')),
    config,
  );
  const scores = async () => {
    const pulses = await useCase.execute({
      organizationId: 'org-1',
      sprints: [
        { sprintId: 'tkt-1', projectId: 'project-tkt', projectKey: 'TKT' },
        { sprintId: 'web-4', projectId: 'project-web', projectKey: 'WEB' },
      ],
    });
    return Object.fromEntries([...pulses].map(([sprintId, { score }]) => [sprintId, score]));
  };
  return { useCase, scores, sprints, sprint, issues, saved, progress };
}

describe('ReadSprintPulsesUseCase', () => {
  it('gives the saved Pulse of two sprints without measuring them again', async () => {
    const { scores, progress } = setUp();
    expect(await scores()).toEqual({ 'tkt-1': 79, 'web-4': 100 });
    // Changes without an event: a new measurement would see them.
    progress('tkt-1', 0);
    progress('web-4', 0);

    expect(await scores()).toEqual({ 'tkt-1': 79, 'web-4': 100 });
  });

  it('measures only the sprint whose saved Pulse is stale', async () => {
    const { scores, progress, saved } = setUp();
    await scores();
    progress('tkt-1', 10);
    progress('web-4', 0);
    await saved.markChanged('org-1', 'tkt-1');

    expect(await scores()).toEqual({ 'tkt-1': 100, 'web-4': 100 });
  });

  it('leaves out a sprint that is completed during the calculation', async () => {
    const { scores, sprints, sprint, issues } = setUp();
    const list = issues.list.bind(issues);
    issues.list = async (request) => {
      if (request.sprintId === 'tkt-1') {
        sprints.add('project-tkt', { ...sprint, isActive: false });
      }
      return list(request);
    };

    expect(await scores()).toEqual({ 'web-4': 100 });
  });

  it('leaves out a sprint that is not active, even with a saved Pulse', async () => {
    const { scores, sprints, sprint } = setUp();
    await scores();
    sprints.add('project-tkt', { ...sprint, isActive: false });

    expect(await scores()).toEqual({ 'web-4': 100 });
  });
});
