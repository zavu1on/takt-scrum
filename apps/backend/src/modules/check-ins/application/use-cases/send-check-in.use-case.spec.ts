import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import {
  CheckInAlreadySentError,
  CheckInSprintNotFoundError,
} from '../../domain/check-ins.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { SendCheckInUseCase, type SendCheckInCommand } from './send-check-in.use-case.js';

const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';

describe('SendCheckInUseCase', () => {
  let checkIns: InMemoryCheckInRepository;
  let clock: FixedClock;
  let sendCheckIn: SendCheckInUseCase;

  beforeEach(() => {
    checkIns = new InMemoryCheckInRepository();
    clock = new FixedClock(new Date(MONDAY));
    const sprints = new InMemoryCheckInSprints();
    sprints.add('project-tkt', { id: 'sprint-tkt', isActive: true });
    sprints.add('project-web', { id: 'sprint-web', isActive: true });
    const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    sendCheckIn = new SendCheckInUseCase(checkIns, sprints, calendars, clock);
  });

  const send = (command: Partial<SendCheckInCommand> = {}) =>
    sendCheckIn.execute({
      organizationId: 'org-1',
      membershipId: 'membership-boris',
      projectId: 'project-tkt',
      sprintId: 'sprint-tkt',
      userId: 'boris',
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: null,
      confidence: 4,
      ...command,
    });

  const stored = async (date = '2027-01-11') =>
    checkIns.all().filter((checkIn) => checkIn.date.toString() === date);

  it('saves the check-in of today', async () => {
    const checkIn = await send();

    expect(await stored()).toEqual([checkIn]);
  });

  it('refuses a second check-in of the same day and keeps the first one', async () => {
    await send();

    await expect(send({ confidence: 2 })).rejects.toThrow(CheckInAlreadySentError);

    expect((await stored()).map((checkIn) => checkIn.confidence.level)).toEqual([4]);
  });

  it('accepts the check-in of the next working day', async () => {
    await send();
    clock.set(new Date(TUESDAY));

    await send();

    expect(await stored('2027-01-12')).toHaveLength(1);
  });

  it('accepts the check-ins of two people in the same sprint', async () => {
    await send();

    await send({ userId: 'anna', membershipId: 'membership-anna' });

    expect(await stored()).toHaveLength(2);
  });

  it('does not find a sprint of another project', async () => {
    await expect(send({ sprintId: 'sprint-web' })).rejects.toThrow(CheckInSprintNotFoundError);

    expect(await stored()).toEqual([]);
  });
});
