import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemoryPulseSprints } from '../../testing/in-memory-pulse-sprints.js';
import { InMemorySavedPulses } from '../../testing/in-memory-saved-pulses.js';
import { RecordingPulseRecalculationQueue } from '../../testing/recording-pulse-recalculation-queue.js';
import { RequestPulseRecalculationUseCase } from './request-pulse-recalculation.use-case.js';

const COMMAND = { organizationId: 'org-1', projectId: 'project-tkt', sprintId: 'sprint-1' };

function setUp({ isActive }: { isActive: boolean }) {
  const sprints = new InMemoryPulseSprints();
  const saved = new InMemorySavedPulses();
  const queue = new RecordingPulseRecalculationQueue();
  // 00:30 of Tuesday in Moscow, still Monday in UTC.
  const clock = new FixedClock(new Date('2027-01-11T21:30:00Z'));
  sprints.add(COMMAND.projectId, {
    id: COMMAND.sprintId,
    isActive,
    period: { start: CalendarDate.parse('2027-01-04'), end: CalendarDate.parse('2027-01-17') },
    committedPoints: 10,
    startedAt: null,
  });
  const useCase = new RequestPulseRecalculationUseCase(
    sprints,
    saved,
    queue,
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    clock,
  );
  const changedNo = async () => (await saved.find([COMMAND.sprintId])).get(COMMAND.sprintId);
  return { useCase, changedNo, queue };
}

describe('RequestPulseRecalculationUseCase', () => {
  it('marks the Pulse of an active sprint as changed', async () => {
    const { useCase, changedNo } = setUp({ isActive: true });

    await useCase.execute(COMMAND);

    expect((await changedNo())?.changedNo).toBeGreaterThan(0);
  });

  it('queues a recalculation for the day of the organization at the request', async () => {
    const { useCase, queue } = setUp({ isActive: true });

    await useCase.execute(COMMAND);

    expect(queue.jobs).toEqual([{ ...COMMAND, day: CalendarDate.parse('2027-01-12') }]);
  });

  it('leaves the Pulse marked as changed when the queue refuses the job', async () => {
    const { useCase, changedNo, queue } = setUp({ isActive: true });
    queue.enqueue = () => Promise.reject(new Error('The queue is down'));

    await expect(useCase.execute(COMMAND)).rejects.toThrow('The queue is down');

    expect((await changedNo())?.changedNo).toBeGreaterThan(0);
  });

  // A planned and a completed sprint are the same to the port: both are not active.
  it('does nothing for a sprint that is not active', async () => {
    const { useCase, changedNo, queue } = setUp({ isActive: false });

    await useCase.execute(COMMAND);

    expect(await changedNo()).toBeUndefined();
    expect(queue.jobs).toEqual([]);
  });
});
