import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInIssues } from '../../testing/in-memory-check-in-issues.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { RollingBackUnitOfWork } from '../../testing/rolling-back-unit-of-work.js';
import { GetMyCheckInUseCase, type GetMyCheckInCommand } from './get-my-check-in.use-case.js';
import { CheckInSentHandlers } from '../check-in-sent-handlers.js';
import { SendCheckInUseCase } from './send-check-in.use-case.js';

const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';

describe('GetMyCheckInUseCase', () => {
  let clock: FixedClock;
  let issues: InMemoryCheckInIssues;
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
    issues = new InMemoryCheckInIssues();
    sendCheckIn = new SendCheckInUseCase(
      checkIns,
      sprints,
      calendars,
      clock,
      issues,
      new RollingBackUnitOfWork(checkIns),
      new CheckInSentHandlers(),
    );
    getMyCheckIn = new GetMyCheckInUseCase(checkIns, sprints, calendars, clock, issues);
  });

  const who = {
    organizationId: 'org-1',
    membershipId: 'membership-boris',
    projectId: 'project-tkt',
    projectKey: 'TKT',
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
      linkedIssueIds: [],
    });
  const mine = (command: Partial<GetMyCheckInCommand> = {}) =>
    getMyCheckIn.execute({ ...who, ...command });

  it('allows sending when only another person sent a check-in today', async () => {
    await send('anna');

    expect(await mine()).toEqual({ canCheckIn: true, checkIn: null, linkedIssues: [] });
  });

  it('gives the check-in of today and does not allow sending a second one', async () => {
    const { checkIn } = await send();

    expect(await mine()).toEqual({ canCheckIn: false, checkIn, linkedIssues: [] });
  });

  it('names the linked issues that still exist with their current titles', async () => {
    issues.add({ id: 'issue-1', key: 'TKT-1', title: 'Форма входа' });
    issues.add({ id: 'issue-2', key: 'TKT-2', title: 'Описать API' });
    await sendCheckIn.execute({
      ...who,
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: 'Жду доступ',
      confidence: 4,
      linkedIssueIds: ['issue-2', 'issue-1'],
    });
    issues.add({ id: 'issue-1', key: 'TKT-1', title: 'Вход по паролю' });
    issues.remove('issue-2');

    expect((await mine()).linkedIssues).toEqual([
      { id: 'issue-1', key: 'TKT-1', title: 'Вход по паролю' },
    ]);
  });

  it('does not give the check-in of yesterday', async () => {
    await send();
    clock.set(new Date(TUESDAY));

    expect(await mine()).toEqual({ canCheckIn: true, checkIn: null, linkedIssues: [] });
  });

  it('does not allow sending on a day that is not a working day', async () => {
    clock.set(new Date(SUNDAY));

    expect(await mine()).toEqual({ canCheckIn: false, checkIn: null, linkedIssues: [] });
  });

  it('does not allow sending to a sprint that is not active', async () => {
    expect(await mine({ sprintId: 'sprint-planned' })).toEqual({
      canCheckIn: false,
      checkIn: null,
      linkedIssues: [],
    });
  });

  it('does not find a sprint of another project', async () => {
    await expect(mine({ sprintId: 'sprint-web' })).rejects.toThrow(CheckInSprintNotFoundError);
  });
});
