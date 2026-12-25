import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseIssueStatuses } from '../../domain/pulse-issue.js';
import { PulseSprintNotActiveError, PulseSprintNotFoundError } from '../../domain/pulse.errors.js';
import { ConfidenceComponent } from '../../domain/confidence-component.js';
import { PulseComponentKinds } from '../../domain/pulse-component.js';
import { PulseZones, type SprintPulse } from '../../domain/sprint-pulse.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseCheckIns } from '../../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../../testing/in-memory-pulse-participants.js';
import { InMemoryPulseSnapshots } from '../../testing/in-memory-pulse-snapshots.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { aPulseIssue } from '../../testing/pulse.factory.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';
import { GetSprintPulseUseCase } from './get-sprint-pulse.use-case.js';

const day = (text: string) => CalendarDate.parse(text);

// 2027-01-11 is a Monday. The organization lives in Europe/Moscow (UTC+3).
const MONDAY = new Date('2027-01-11T07:00:00Z');

const COMMAND = {
  organizationId: 'org-1',
  membershipId: 'membership-anna',
  projectId: 'project-tkt',
  projectKey: 'TKT',
  sprintId: 'sprint-1',
};

/** The active "Sprint 1" from 4 to 17 January with 10 of 20 SP done: every component is 1. */
function setUp() {
  const sprints = new InMemoryPulseSprints();
  const issues = new InMemoryPulseIssues();
  const checkIns = new InMemoryPulseCheckIns();
  const participants = new InMemoryPulseParticipants();
  const clock = new FixedClock(MONDAY);
  const sprint = {
    id: COMMAND.sprintId,
    isActive: true,
    period: { start: day('2027-01-04'), end: day('2027-01-17') },
    committedPoints: 20,
    startedAt: new Date('2027-01-04T07:00:00Z'),
  };
  sprints.add(COMMAND.projectId, sprint, { log: [], committedIssueCount: 2 });
  issues.put(COMMAND.sprintId, [
    aPulseIssue({ storyPoints: 10, status: PulseIssueStatuses.Done }),
    aPulseIssue({ storyPoints: 10 }),
  ]);
  participants.put('TKT', ['anna', 'boris', 'vera']);
  const config = PulseConfig.default();
  const useCase = new GetSprintPulseUseCase(
    sprints,
    new SprintPulseMeter(sprints, issues, checkIns, participants, config),
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    new InMemoryPulseSnapshots(),
    clock,
    config,
  );
  const report = (userId: string, date: string, level: number) =>
    checkIns.add(COMMAND.sprintId, { userId, date: day(date), level });
  return { useCase, sprints, issues, participants, clock, sprint, report };
}

function componentOf(pulse: SprintPulse, kind: PulseComponentKinds.Confidence) {
  return pulse.components.find(
    (component): component is ConfidenceComponent => component.kind === kind,
  );
}

describe('GetSprintPulseUseCase', () => {
  it('scores a healthy sprint 100 in the steady zone on a working day', async () => {
    const { useCase } = setUp();

    const { pulse } = await useCase.execute(COMMAND);

    expect(pulse).toMatchObject({ score: 100, zone: PulseZones.Steady });
  });

  it('refuses a sprint of another project', async () => {
    const { useCase } = setUp();

    const result = useCase.execute({ ...COMMAND, projectId: 'project-web', projectKey: 'WEB' });

    await expect(result).rejects.toThrow(PulseSprintNotFoundError);
  });

  // A planned and a completed sprint are the same to the port: both are not active.
  it('refuses a sprint that is not active', async () => {
    const { useCase, sprints, sprint } = setUp();
    sprints.add(COMMAND.projectId, { ...sprint, isActive: false });

    const result = useCase.execute(COMMAND);

    await expect(result).rejects.toThrow(PulseSprintNotActiveError);
  });

  it('leaves the confidence out of a sprint without check-ins', async () => {
    const { useCase } = setUp();

    const { pulse } = await useCase.execute(COMMAND);

    expect(componentOf(pulse, PulseComponentKinds.Confidence)).toMatchObject({ value: null });
    expect(pulse.score).toBe(100);
  });

  it('takes the reports of the last two working days of the sprint', async () => {
    const { useCase, report } = setUp();
    report('boris', '2027-01-07', 1);
    report('boris', '2027-01-08', 4);
    report('boris', '2027-01-11', 2);
    report('anna', '2027-01-11', 3);

    const { pulse } = await useCase.execute(COMMAND);

    const confidence = componentOf(pulse, PulseComponentKinds.Confidence);
    expect(confidence).toMatchObject({ averageConfidence: 3 });
    expect(confidence?.participation).toBeCloseTo(2 / 3);
    expect(confidence?.value).toBeCloseTo(0.55);
    expect(pulse.score).toBe(93);
  });

  it('counts Thursday and Friday on Sunday', async () => {
    const { useCase, clock, participants, report } = setUp();
    clock.set(new Date('2027-01-10T07:00:00Z'));
    participants.put('TKT', ['boris']);
    report('boris', '2027-01-07', 5);
    report('boris', '2027-01-08', 3);

    const { pulse } = await useCase.execute(COMMAND);

    expect(componentOf(pulse, PulseComponentKinds.Confidence)?.value).toBeCloseTo(0.825);
  });

  it('takes the day of the organization when UTC is still on the day before', async () => {
    const { useCase, clock, report } = setUp();
    // 00:30 on Monday 11 January in Moscow.
    clock.set(new Date('2027-01-10T21:30:00Z'));
    report('boris', '2027-01-11', 1);

    const { pulse } = await useCase.execute(COMMAND);

    expect(componentOf(pulse, PulseComponentKinds.Confidence)).toMatchObject({
      averageConfidence: 1,
    });
  });

  it('adds an Owner outside the project to the participants only after a check-in', async () => {
    const { useCase, report } = setUp();

    const { pulse: before } = await useCase.execute(COMMAND);
    report('oleg', '2027-01-11', 5);
    const { pulse: after } = await useCase.execute(COMMAND);

    expect(componentOf(before, PulseComponentKinds.Confidence)).toMatchObject({ value: null });
    expect(componentOf(after, PulseComponentKinds.Confidence)).toMatchObject({
      participation: 1 / 4,
    });
  });

  it('counts the check-in of an author who has been removed from the project', async () => {
    const { useCase, participants, report } = setUp();
    report('boris', '2027-01-11', 2);
    participants.put('TKT', ['anna', 'vera']);

    const { pulse } = await useCase.execute(COMMAND);

    expect(componentOf(pulse, PulseComponentKinds.Confidence)).toMatchObject({
      averageConfidence: 2,
      participation: 1 / 3,
    });
  });

  it('does not lower the score for a check-in that is older than the window', async () => {
    const { useCase, clock, issues, report } = setUp();
    clock.set(new Date('2027-01-12T07:00:00Z'));
    // 8 of 20 SP are left, so the sprint is not behind on Tuesday either.
    issues.put(COMMAND.sprintId, [
      aPulseIssue({ storyPoints: 12, status: PulseIssueStatuses.Done }),
      aPulseIssue({ storyPoints: 8 }),
    ]);
    report('boris', '2027-01-07', 1);

    const { pulse } = await useCase.execute(COMMAND);

    expect(componentOf(pulse, PulseComponentKinds.Confidence)).toMatchObject({ value: null });
    expect(pulse.score).toBe(100);
  });

  it('names a stuck issue among the reasons with the stale threshold of 2 working days', async () => {
    const { useCase, issues } = setUp();
    issues.put(COMMAND.sprintId, [
      aPulseIssue({ storyPoints: 10, status: PulseIssueStatuses.Done }),
      aPulseIssue({
        id: 'form',
        number: 1,
        title: 'Форма входа',
        storyPoints: 10,
        status: PulseIssueStatuses.InProgress,
        blocked: true,
      }),
    ]);

    const { pulse } = await useCase.execute(COMMAND);

    expect(pulse.reasons).toMatchObject([
      {
        kind: 'flow',
        quietDays: 2,
        issues: [{ id: 'form', number: 1, title: 'Форма входа', state: 'blocked' }],
      },
    ]);
  });

  it('begins the cardiogram on the day of the organization on which the sprint was started', async () => {
    const { useCase, sprints, sprint } = setUp();
    // 00:30 on Friday 1 January in Moscow.
    const startedAt = new Date('2026-12-31T21:30:00Z');
    sprints.add(COMMAND.projectId, { ...sprint, startedAt });

    const { cardiogram } = await useCase.execute(COMMAND);

    expect(cardiogram.days[0]?.date.toString()).toBe('2027-01-01');
  });
});
