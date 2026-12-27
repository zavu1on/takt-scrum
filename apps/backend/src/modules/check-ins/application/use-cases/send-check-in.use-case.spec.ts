import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import {
  CheckInAlreadySentError,
  CheckInIssuesUnavailableError,
  CheckInSprintNotActiveError,
  CheckInSprintNotFoundError,
  NotWorkingDayError,
} from '../../domain/check-ins.errors.js';
import { CheckInSentHandlers, type CheckInSent } from '../check-in-sent-handlers.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryCheckInIssues } from '../../testing/in-memory-check-in-issues.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { InMemoryCheckInSprints } from '../../testing/in-memory-check-in-sprints.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { RollingBackUnitOfWork } from '../../testing/rolling-back-unit-of-work.js';
import { SendCheckInUseCase, type SendCheckInCommand } from './send-check-in.use-case.js';

const MONDAY = '2027-01-11T07:00:00Z';
const TUESDAY = '2027-01-12T07:00:00Z';
const FIRST = { id: 'issue-1', key: 'TKT-1', title: 'Форма входа' };
const SECOND = { id: 'issue-2', key: 'TKT-2', title: 'Описать API' };

describe('SendCheckInUseCase', () => {
  let checkIns: InMemoryCheckInRepository;
  let clock: FixedClock;
  let issues: InMemoryCheckInIssues;
  let sprints: InMemoryCheckInSprints;
  let sendCheckIn: SendCheckInUseCase;
  let reported: CheckInSent[];

  beforeEach(() => {
    checkIns = new InMemoryCheckInRepository();
    clock = new FixedClock(new Date(MONDAY));
    sprints = new InMemoryCheckInSprints();
    sprints.add('project-tkt', { id: 'sprint-tkt', isActive: true });
    sprints.add('project-web', { id: 'sprint-web', isActive: true });
    sprints.add('project-tkt', { id: 'sprint-done', isActive: false });
    const calendars = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    issues = new InMemoryCheckInIssues();
    issues.add(FIRST);
    issues.add(SECOND);
    reported = [];
    const handlers = new CheckInSentHandlers();
    handlers.register((event) => {
      reported.push(event);
      return Promise.resolve();
    });
    sendCheckIn = new SendCheckInUseCase(
      checkIns,
      sprints,
      calendars,
      clock,
      issues,
      new RollingBackUnitOfWork(checkIns),
      handlers,
    );
  });

  const send = (command: Partial<SendCheckInCommand> = {}) =>
    sendCheckIn.execute({
      organizationId: 'org-1',
      membershipId: 'membership-boris',
      projectId: 'project-tkt',
      projectKey: 'TKT',
      sprintId: 'sprint-tkt',
      userId: 'boris',
      doneText: 'Сделал',
      planText: 'Сделаю',
      blockersText: null,
      confidence: 4,
      linkedIssueIds: [],
      ...command,
    });

  const stored = async (date = '2027-01-11') =>
    checkIns.all().filter((checkIn) => checkIn.date.toString() === date);

  it('saves the check-in of today', async () => {
    const { checkIn, linkedIssues } = await send();

    expect(await stored()).toEqual([checkIn]);
    expect(linkedIssues).toEqual([]);
  });

  it('saves the chosen issues and gives them in the order of the choice', async () => {
    const { checkIn, linkedIssues } = await send({
      blockersText: 'Жду доступ',
      linkedIssueIds: ['issue-2', 'issue-1'],
    });

    expect(checkIn.linkedIssues.ids).toEqual(['issue-2', 'issue-1']);
    expect(linkedIssues).toEqual([SECOND, FIRST]);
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

  describe('with linked issues', () => {
    const blocked = { blockersText: '  Жду доступ  ', linkedIssueIds: ['issue-1', 'issue-2'] };

    it('blocks them in the sprint with the blockers text as the reason and the author as actor', async () => {
      await send(blocked);

      expect(issues.blocks()).toEqual([
        {
          organizationId: 'org-1',
          projectId: 'project-tkt',
          sprintId: 'sprint-tkt',
          issueIds: ['issue-1', 'issue-2'],
          actorUserId: 'boris',
          reason: 'Жду доступ',
        },
      ]);
    });

    it('holds the project before it reads the sprint, saves the check-in and blocks', async () => {
      const calls: string[] = [];
      for (const [target, method] of [
        [issues, 'hold'],
        [sprints, 'find'],
        [checkIns, 'add'],
        [issues, 'block'],
      ] as const) {
        const methods = target as unknown as Record<string, (...args: unknown[]) => unknown>;
        const original = methods[method]!.bind(target);
        vi.spyOn(methods, method).mockImplementation((...args: unknown[]) => {
          calls.push(method);
          return original(...args);
        });
      }

      await send(blocked);

      expect(calls).toEqual(['hold', 'find', 'add', 'block']);
      expect(issues.holds()).toEqual([{ organizationId: 'org-1', projectId: 'project-tkt' }]);
    });

    it('neither holds nor blocks anything without linked issues', async () => {
      await send({ blockersText: 'Жду доступ' });

      expect(issues.holds()).toEqual([]);
      expect(issues.blocks()).toEqual([]);
    });

    it('blocks nothing when the check-in of today is already sent', async () => {
      await send();

      await expect(send(blocked)).rejects.toThrow(CheckInAlreadySentError);

      expect(issues.blocks()).toEqual([]);
    });

    it('saves no check-in when an issue is not available', async () => {
      await expect(
        send({ ...blocked, linkedIssueIds: ['issue-1', 'deleted-issue'] }),
      ).rejects.toThrow(CheckInIssuesUnavailableError);

      expect(await stored()).toEqual([]);
    });

    it('takes a new check-in after a refusal', async () => {
      await expect(send({ ...blocked, linkedIssueIds: ['deleted-issue'] })).rejects.toThrow(
        CheckInIssuesUnavailableError,
      );

      await send({ ...blocked, linkedIssueIds: ['issue-1'] });

      expect(await stored()).toHaveLength(1);
      expect(issues.blocks()).toMatchObject([{ issueIds: ['issue-1'] }]);
    });

    it('refuses an inactive sprint before it looks at the issues', async () => {
      await expect(
        send({ ...blocked, sprintId: 'sprint-done', linkedIssueIds: ['deleted-issue'] }),
      ).rejects.toThrow(CheckInSprintNotActiveError);
    });
  });

  describe('the report of a sent check-in', () => {
    const sent = { organizationId: 'org-1', projectId: 'project-tkt', sprintId: 'sprint-tkt' };
    const blocking = { blockersText: 'Жду доступ', linkedIssueIds: ['issue-1', 'issue-2'] };

    it.each([
      ['without linked issues', {}],
      ['with linked issues', blocking],
    ])('is made once for a check-in %s', async (_name, command) => {
      await send(command);

      expect(reported).toEqual([sent]);
    });

    it('comes after the issues are blocked', async () => {
      const block = vi.spyOn(issues, 'block').mockRejectedValue(new Error('the block fails'));

      await expect(send(blocking)).rejects.toThrow('the block fails');

      expect(block).toHaveBeenCalled();
      expect(reported).toEqual([]);
    });

    it('is not made on a day that is not a working day', async () => {
      clock.set(new Date('2027-01-16T07:00:00Z'));

      await expect(send()).rejects.toThrow(NotWorkingDayError);
      await expect(send(blocking)).rejects.toThrow(NotWorkingDayError);

      expect(reported).toEqual([]);
    });

    it('is not made for a second check-in of the day', async () => {
      await send();
      reported.length = 0;

      await expect(send()).rejects.toThrow(CheckInAlreadySentError);
      await expect(send(blocking)).rejects.toThrow(CheckInAlreadySentError);

      expect(reported).toEqual([]);
    });

    it('is not made when a linked issue is not available', async () => {
      await expect(send({ ...blocking, linkedIssueIds: ['deleted-issue'] })).rejects.toThrow(
        CheckInIssuesUnavailableError,
      );

      expect(reported).toEqual([]);
    });
  });
});
