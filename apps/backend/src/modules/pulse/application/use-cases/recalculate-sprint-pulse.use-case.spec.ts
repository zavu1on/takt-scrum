import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseCheckIns } from '../../testing/in-memory-pulse-check-ins.js';
import { InMemoryPulseIssues } from '../../testing/in-memory-pulse-issues.js';
import { InMemoryPulseParticipants } from '../../testing/in-memory-pulse-participants.js';
import { InMemoryPulseProjects } from '../../testing/in-memory-pulse-projects.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../../testing/in-memory-saved-pulses.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';
import { ImmediateUnitOfWork } from '../../../issues/testing/immediate-unit-of-work.js';
import { ArrhythmiaHandlers } from '../arrhythmia-handlers.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { SprintPulseRecorder } from '../sprint-pulse-recorder.js';
import { RecalculateSprintPulseUseCase } from './recalculate-sprint-pulse.use-case.js';

const day = (text: string) => CalendarDate.parse(text);
const JOB = {
  organizationId: 'org-1',
  projectId: 'project-tkt',
  sprintId: 'sprint-1',
  day: day('2027-01-11'),
};

function setUp({ isActive = true, archived = false } = {}) {
  const sprints = new InMemoryPulseSprints();
  const projects = new InMemoryPulseProjects();
  const saved = new InMemorySavedPulses();
  const config = PulseConfig.default();
  sprints.add(JOB.projectId, {
    id: JOB.sprintId,
    isActive,
    period: { start: day('2027-01-04'), end: day('2027-01-17') },
    committedPoints: 10,
    startedAt: new Date('2027-01-04T07:00:00Z'),
  });
  if (!archived) projects.add(JOB.projectId, 'TKT');
  const meter = new SprintPulseMeter(
    sprints,
    new InMemoryPulseIssues(),
    new InMemoryPulseCheckIns(),
    new InMemoryPulseParticipants(),
    config,
  );
  const useCase = new RecalculateSprintPulseUseCase(
    sprints,
    projects,
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    new SprintPulseRecorder(
      sprints,
      meter,
      saved,
      config,
      new ImmediateUnitOfWork(),
      new ArrhythmiaHandlers(),
      new FixedClock(new Date('2027-01-11T09:00:00Z')),
    ),
  );
  const savedPulse = async () => (await saved.find([JOB.sprintId])).get(JOB.sprintId);
  return { useCase, savedPulse };
}

describe('RecalculateSprintPulseUseCase', () => {
  it('saves the Pulse of the day of the job', async () => {
    const { useCase, savedPulse } = setUp();

    await useCase.execute(JOB);

    expect((await savedPulse())?.calculation?.day).toEqual(day('2027-01-11'));
  });

  it('saves nothing for a completed sprint', async () => {
    const { useCase, savedPulse } = setUp({ isActive: false });

    await useCase.execute(JOB);

    expect(await savedPulse()).toBeUndefined();
  });

  it('saves nothing for a sprint of an archived project', async () => {
    const { useCase, savedPulse } = setUp({ archived: true });

    await useCase.execute(JOB);

    expect(await savedPulse()).toBeUndefined();
  });
});
