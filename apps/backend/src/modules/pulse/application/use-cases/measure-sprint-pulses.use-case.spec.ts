import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseIssueStatuses } from '../../domain/pulse-issue.js';
import { PulseZones } from '../../domain/sprint-pulse.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseCheckIns } from '../../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../../testing/in-memory-pulse-participants.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { aPulseIssue } from '../../testing/pulse.factory.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';
import { MeasureSprintPulsesUseCase } from './measure-sprint-pulses.use-case.js';

const day = (text: string) => CalendarDate.parse(text);

/** Two active sprints from 4 to 17 January, measured on Monday 11 January. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const issues = new InMemoryPulseIssues();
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
  // 13 of 20 SP are left in the middle of the sprint.
  issues.put('tkt-1', [
    aPulseIssue({ storyPoints: 7, status: PulseIssueStatuses.Done }),
    aPulseIssue({ storyPoints: 13 }),
  ]);
  issues.put('web-4', [
    aPulseIssue({ storyPoints: 10, status: PulseIssueStatuses.Done }),
    aPulseIssue({ storyPoints: 10 }),
  ]);
  const config = PulseConfig.default();
  const useCase = new MeasureSprintPulsesUseCase(
    sprints,
    new SprintPulseMeter(
      sprints,
      issues,
      new InMemoryPulseCheckIns(),
      new InMemoryPulseParticipants(),
      config,
    ),
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    new FixedClock(new Date('2027-01-11T07:00:00Z')),
  );
  const measure = () =>
    useCase.execute({
      organizationId: 'org-1',
      sprints: [
        { sprintId: 'tkt-1', projectId: 'project-tkt', projectKey: 'TKT' },
        { sprintId: 'web-4', projectId: 'project-web', projectKey: 'WEB' },
      ],
    });
  return { measure, sprints, sprint };
}

describe('MeasureSprintPulsesUseCase', () => {
  it('measures two sprints in one call', async () => {
    const { measure } = setUp();

    const pulses = await measure();

    expect([...pulses.keys()]).toEqual(['tkt-1', 'web-4']);
    expect(pulses.get('tkt-1')).toMatchObject({ score: 79, zone: PulseZones.Skip });
    expect(pulses.get('web-4')).toMatchObject({ score: 100, zone: PulseZones.Steady });
  });

  it('leaves out a sprint that is not active any more', async () => {
    const { measure, sprints, sprint } = setUp();
    sprints.add('project-tkt', { ...sprint, isActive: false });

    expect([...(await measure()).keys()]).toEqual(['web-4']);
  });
});
