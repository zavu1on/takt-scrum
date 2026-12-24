import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { GetMyCheckInUseCase, type GetMyCheckInCommand } from './get-my-check-in.use-case.js';
import { SendCheckInUseCase } from './send-check-in.use-case.js';

const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';

describe('GetMyCheckInUseCase', () => {
  let clock: FixedClock;
  let sendCheckIn: SendCheckInUseCase;
  let getMyCheckIn: GetMyCheckInUseCase;

  beforeEach(() => {
    const checkIns = new InMemoryCheckInRepository();
    clock = new FixedClock(new Date(MONDAY));
    const sprints = new InMemoryCheckInSprints();
    sprints.add('project-tkt', { id: 'sprint-tkt', isActive: true });
    sprints.add('project-tkt', { id: 'sprint-planned', isActive: false });
    sprints.add('project-web', { id: 'sprint-web', isActive: true });
    const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    sendCheckIn = new SendCheckInUseCase(checkIns, sprints, calendars, clock);
    getMyCheckIn = new GetMyCheckInUseCase(checkIns, sprints, calendars, clock);
  });

  const who = {
    organizationId: 'org-1',
    membershipId: 'membership-boris',
    projectId: 'project-tkt',
    sprintId: 'sprint-tkt',
    userId: 'boris',
  };
  const send = (userId = 'boris') =>
    sendCheckIn.execute({
      ...who,
      userId,
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: null,
      confidence: 4,
    });
  const mine = (command: Partial<GetMyCheckInCommand> = {}) =>
    getMyCheckIn.execute({ ...who, ...command });

  it('allows sending when only another person sent a check-in today', async () => {
    await send('anna');

    expect(await mine()).toEqual({ canCheckIn: true, checkIn: null });
  });

  it('gives the check-in of today and does not allow sending a second one', async () => {
    const sent = await send();

    expect(await mine()).toEqual({ canCheckIn: false, checkIn: sent });
  });

  it('does not give the check-in of yesterday', async () => {
    await send();
    clock.set(new Date(TUESDAY));

    expect(await mine()).toEqual({ canCheckIn: true, checkIn: null });
  });

  it('does not allow sending on a day that is not a working day', async () => {
    clock.set(new Date(SUNDAY));

    expect(await mine()).toEqual({ canCheckIn: false, checkIn: null });
  });

  it('does not allow sending to a sprint that is not active', async () => {
    expect(await mine({ sprintId: 'sprint-planned' })).toEqual({
      canCheckIn: false,
      checkIn: null,
    });
  });

  it('does not find a sprint of another project', async () => {
    await expect(mine({ sprintId: 'sprint-web' })).rejects.toThrow(CheckInSprintNotFoundError);
  });
});
