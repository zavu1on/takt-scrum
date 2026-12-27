import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInIssues } from '../../testing/in-memory-check-in-issues.js';
import { InMemoryCheckInProjects } from '../../testing/in-memory-check-in-projects.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { RollingBackUnitOfWork } from '../../testing/rolling-back-unit-of-work.js';
import {
  ListTodayCheckInsUseCase,
  type ListTodayCheckInsCommand,
} from './list-today-check-ins.use-case.js';
import { CheckInSentHandlers } from '../check-in-sent-handlers.js';
import { SendCheckInUseCase } from './send-check-in.use-case.js';

const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';

describe('ListTodayCheckInsUseCase', () => {
  let clock: FixedClock;
  let sendCheckIn: SendCheckInUseCase;
  let listToday: ListTodayCheckInsUseCase;

  beforeEach(() => {
    const checkIns = new InMemoryCheckInRepository();
    clock = new FixedClock(new Date(MONDAY));
    const projects = new InMemoryCheckInProjects();
    const sprints = new InMemoryCheckInSprints();
    for (const key of ['TKT', 'WEB']) {
      projects.add(`project-${key}`, key);
      projects.addMember('membership-anna', key);
      sprints.add(`project-${key}`, { id: `sprint-${key}`, isActive: true });
    }
    projects.addMember('membership-boris', 'TKT');
    projects.add('project-OLD', 'OLD');
    sprints.add('project-OLD', { id: 'sprint-planned', isActive: false });
    const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    sendCheckIn = new SendCheckInUseCase(
      checkIns,
      sprints,
      calendars,
      clock,
      new InMemoryCheckInIssues(),
      new RollingBackUnitOfWork(checkIns),
      new CheckInSentHandlers(),
    );
    listToday = new ListTodayCheckInsUseCase(checkIns, projects, sprints, calendars, clock);
  });

  const actor = (
    name: string,
    organizationRole: ListTodayCheckInsCommand['organizationRole'] = 'member',
  ) => ({
    organizationId: 'org-1',
    membershipId: `membership-${name}`,
    organizationRole,
    userId: name,
  });
  const send = (name: string, key: string) =>
    sendCheckIn.execute({
      ...actor(name),
      projectId: `project-${key}`,
      projectKey: key,
      sprintId: `sprint-${key}`,
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: null,
      confidence: 4,
      linkedIssueIds: [],
    });

  it('marks the sprint with a check-in of today as sent and the other one as available', async () => {
    await send('anna', 'TKT');

    expect(await listToday.execute(actor('anna'))).toEqual([
      { sprintId: 'sprint-TKT', state: 'sent' },
      { sprintId: 'sprint-WEB', state: 'available' },
    ]);
  });

  it('leaves out a project where the member may not check in', async () => {
    expect(await listToday.execute(actor('boris'))).toEqual([
      { sprintId: 'sprint-TKT', state: 'available' },
    ]);
  });

  it('covers every project for an Admin outside the projects', async () => {
    expect(await listToday.execute(actor('vera', 'admin'))).toEqual([
      { sprintId: 'sprint-TKT', state: 'available' },
      { sprintId: 'sprint-WEB', state: 'available' },
    ]);
  });

  it('gives nothing to send on a day that is not a working day', async () => {
    clock.set(new Date(SUNDAY));

    expect(await listToday.execute(actor('anna'))).toEqual([]);
  });

  it('offers to send again on the next working day', async () => {
    await send('boris', 'TKT');
    clock.set(new Date(TUESDAY));

    expect(await listToday.execute(actor('boris'))).toEqual([
      { sprintId: 'sprint-TKT', state: 'available' },
    ]);
  });
});
