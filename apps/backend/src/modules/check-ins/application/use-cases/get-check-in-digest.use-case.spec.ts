import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import {
  CheckInSprintNotActiveError,
  CheckInSprintNotFoundError,
} from '../../domain/check-ins.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInIssues } from '../../testing/in-memory-check-in-issues.js';
import { InMemoryCheckInProjects } from '../../testing/in-memory-check-in-projects.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryCheckInUsers } from '../../testing/in-memory-check-in-users.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { RollingBackUnitOfWork } from '../../testing/rolling-back-unit-of-work.js';
import { GetCheckInDigestUseCase } from './get-check-in-digest.use-case.js';
import { CheckInSentHandlers } from '../check-in-sent-handlers.js';
import { SendCheckInUseCase } from './send-check-in.use-case.js';

// 2027-01-08 is a Friday, 2027-01-10 is a Sunday and 2027-01-11 is a Monday.
const FRIDAY = '2027-01-08T07:00:00Z';
const SUNDAY = '2027-01-10T07:00:00Z';
const MONDAY = '2027-01-11T07:00:00Z';
const MONDAY_LATER = '2027-01-11T08:00:00Z';

const person = (userId: string, name: string) => ({ userId, name, avatarUrl: null });
const ANNA = person('anna', 'Анна');
const BORIS = person('boris', 'Борис');
const VERA = person('vera', 'Вера');

describe('GetCheckInDigestUseCase', () => {
  let clock: FixedClock;
  let issues: InMemoryCheckInIssues;
  let projects: InMemoryCheckInProjects;
  let users: InMemoryCheckInUsers;
  let sendCheckIn: SendCheckInUseCase;
  let getDigest: GetCheckInDigestUseCase;

  beforeEach(() => {
    const checkIns = new InMemoryCheckInRepository();
    clock = new FixedClock(new Date(MONDAY));
    issues = new InMemoryCheckInIssues();
    projects = new InMemoryCheckInProjects();
    users = new InMemoryCheckInUsers();
    const sprints = new InMemoryCheckInSprints();
    for (const user of [ANNA, BORIS, VERA]) users.add(user);
    sprints.add('project-TKT', { id: 'sprint-TKT', isActive: true });
    sprints.add('project-WEB', { id: 'sprint-WEB', isActive: true });
    sprints.add('project-TKT', { id: 'sprint-inactive', isActive: false });
    const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    sendCheckIn = new SendCheckInUseCase(
      checkIns,
      sprints,
      calendars,
      clock,
      issues,
      new RollingBackUnitOfWork(checkIns),
      new CheckInSentHandlers(),
    );
    getDigest = new GetCheckInDigestUseCase(
      checkIns,
      sprints,
      calendars,
      clock,
      projects,
      users,
      issues,
    );
  });

  const send = (
    userId: string,
    { at = MONDAY, key = 'TKT', confidence = 4, linkedIssueIds = [] as string[] } = {},
  ) => {
    clock.set(new Date(at));
    return sendCheckIn.execute({
      organizationId: 'org-1',
      membershipId: `membership-${userId}`,
      projectId: `project-${key}`,
      projectKey: key,
      sprintId: `sprint-${key}`,
      userId,
      doneText: `Сделал ${userId}`,
      planText: 'Сделаю',
      blockersText: 'Жду доступ',
      confidence,
      linkedIssueIds,
    });
  };

  const digest = ({ at = MONDAY_LATER, sprintId = 'sprint-TKT' } = {}) => {
    clock.set(new Date(at));
    return getDigest.execute({
      organizationId: 'org-1',
      membershipId: 'membership-anna',
      projectId: 'project-TKT',
      projectKey: 'TKT',
      sprintId,
    });
  };

  const authorsOf = (result: Awaited<ReturnType<typeof digest>>) =>
    result.checkIns.map((entry) => entry.author?.name ?? null);

  it('gives the check-ins of today with their authors in the order of sending', async () => {
    await send('boris');
    await send('anna', { at: MONDAY_LATER });

    const result = await digest();

    expect(result.date.toString()).toBe('2027-01-11');
    expect(result.isWorkingDay).toBe(true);
    expect(authorsOf(result)).toEqual(['Борис', 'Анна']);
    expect(result.checkIns[0]!.checkIn.doneText.value).toBe('Сделал boris');
  });

  it('leaves out the check-ins of other days and other sprints', async () => {
    await send('boris', { at: FRIDAY });
    await send('anna', { key: 'WEB' });

    expect((await digest()).checkIns).toEqual([]);
  });

  it('names the linked issues of each check-in by their current titles, without deleted ones', async () => {
    issues.add({ id: 'issue-1', key: 'TKT-1', title: 'Форма входа' });
    issues.add({ id: 'issue-2', key: 'TKT-2', title: 'Описать API' });
    issues.add({ id: 'issue-3', key: 'TKT-3', title: 'Ключи' });
    await send('boris', { linkedIssueIds: ['issue-2', 'issue-3', 'issue-1'] });
    await send('anna', { at: MONDAY_LATER, linkedIssueIds: ['issue-1'] });
    issues.add({ id: 'issue-1', key: 'TKT-1', title: 'Вход по паролю' });
    issues.remove('issue-2');

    const [boris, anna] = (await digest()).checkIns;

    expect(boris!.linkedIssues).toEqual([
      { id: 'issue-3', key: 'TKT-3', title: 'Ключи' },
      { id: 'issue-1', key: 'TKT-1', title: 'Вход по паролю' },
    ]);
    expect(anna!.linkedIssues).toEqual([{ id: 'issue-1', key: 'TKT-1', title: 'Вход по паролю' }]);
  });

  it('names the expected people who did not check in today, in the order of the list', async () => {
    projects.setExpected('TKT', [ANNA, BORIS, VERA]);
    await send('boris');

    expect((await digest()).missing).toEqual([ANNA, VERA]);
  });

  it('lists an Admin outside the project only after the check-in', async () => {
    projects.setExpected('TKT', [ANNA]);

    const before = await digest();
    await send('vera');
    const after = await digest();

    expect(authorsOf(before)).toEqual([]);
    expect(before.missing).toEqual([ANNA]);
    expect(authorsOf(after)).toEqual(['Вера']);
    expect(after.missing).toEqual([ANNA]);
  });

  it('averages the confidence of the check-ins of today only', async () => {
    await send('boris', { at: FRIDAY, confidence: 1 });
    await send('anna', { confidence: 5 });
    await send('boris', { confidence: 4 });
    await send('vera', { confidence: 4 });

    expect((await digest()).averageConfidence).toBe(13 / 3);
  });

  it('has no average while nobody checked in today', async () => {
    await send('boris', { at: FRIDAY, confidence: 4 });

    expect((await digest()).averageConfidence).toBeNull();
  });

  it('gives the trend of this sprint from its first check-in to today', async () => {
    await send('boris', { at: '2027-01-07T07:00:00Z', confidence: 5 });
    await send('anna', { at: '2027-01-07T07:00:00Z', confidence: 4 });
    await send('vera', { at: '2027-01-06T07:00:00Z', key: 'WEB', confidence: 1 });
    await send('boris', { confidence: 3 });

    const { trend } = await digest();

    expect(trend.map((day) => [day.date.toString(), day.averageConfidence])).toEqual([
      ['2027-01-07', 4.5],
      ['2027-01-08', null],
      ['2027-01-11', 3],
    ]);
  });

  it('has an empty trend and average and expects everyone while the sprint has no check-ins', async () => {
    projects.setExpected('TKT', [ANNA, BORIS]);

    expect(await digest()).toMatchObject({
      trend: [],
      averageConfidence: null,
      checkIns: [],
      missing: [ANNA, BORIS],
    });
  });

  it('gives only the trend on a day that is not a working day', async () => {
    projects.setExpected('TKT', [ANNA, BORIS]);
    await send('boris', { at: FRIDAY, confidence: 4 });

    const result = await digest({ at: SUNDAY });

    expect(result).toMatchObject({
      isWorkingDay: false,
      checkIns: [],
      missing: [],
      averageConfidence: null,
    });
    expect(result.date.toString()).toBe('2027-01-10');
    expect(result.trend.map((day) => [day.date.toString(), day.averageConfidence])).toEqual([
      ['2027-01-08', 4],
    ]);
  });

  it('keeps the check-in of a deleted account without an author', async () => {
    await send('boris', { confidence: 2 });
    users.remove('boris');

    const result = await digest();

    expect(authorsOf(result)).toEqual([null]);
    expect(result.checkIns[0]!.author).toBeNull();
    expect(result.averageConfidence).toBe(2);
  });

  it('keeps the check-in of a person who left the project and does not expect them', async () => {
    projects.setExpected('TKT', [ANNA, BORIS]);
    await send('boris', { confidence: 2 });
    projects.setExpected('TKT', [ANNA]);

    const result = await digest();

    expect(authorsOf(result)).toEqual(['Борис']);
    expect(result.missing).toEqual([ANNA]);
    expect(result.averageConfidence).toBe(2);
  });

  it('does not name a person who left before the check-in in either list', async () => {
    projects.setExpected('TKT', [ANNA, BORIS]);
    projects.setExpected('TKT', [ANNA]);

    const result = await digest();

    expect(authorsOf(result)).toEqual([]);
    expect(result.missing).toEqual([ANNA]);
  });

  it('refuses a sprint of another project', async () => {
    await expect(digest({ sprintId: 'sprint-WEB' })).rejects.toThrow(CheckInSprintNotFoundError);
  });

  it('refuses a sprint that is not active, on any day', async () => {
    await expect(digest({ sprintId: 'sprint-inactive' })).rejects.toThrow(
      CheckInSprintNotActiveError,
    );
    await expect(digest({ sprintId: 'sprint-inactive', at: SUNDAY })).rejects.toThrow(
      CheckInSprintNotActiveError,
    );
  });
});
