import { describe, expect, it } from 'vitest';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { CheckInText } from './check-in-text.js';
import { CheckIn, type SendCheckInInput } from './check-in.js';
import {
  CheckInSprintNotActiveError,
  MissingBlockersTextError,
  NotWorkingDayError,
} from './check-ins.errors.js';
import { Confidence } from './confidence.js';
import { LinkedIssues } from './linked-issues.js';

const MONDAY = new Date('2027-01-11T07:00:00Z');

const aCheckIn = (input: Partial<SendCheckInInput> = {}) =>
  CheckIn.send({
    id: 'check-in-1',
    organizationId: 'org-1',
    sprint: { id: 'sprint-1', isActive: true },
    userId: 'user-1',
    answers: {
      doneText: CheckInText.create('Сделал'),
      planText: CheckInText.create('Сделаю'),
      blockersText: CheckInText.create('Жду ревью'),
      confidence: Confidence.of(4),
      linkedIssues: LinkedIssues.none(),
    },
    calendar: new WorkingCalendar('Europe/Moscow', WorkingDays.default()),
    now: MONDAY,
    ...input,
  });

describe('CheckIn', () => {
  it('keeps the answers of the author for the sprint', () => {
    const checkIn = aCheckIn();

    expect(checkIn).toMatchObject({
      sprintId: 'sprint-1',
      userId: 'user-1',
      createdAt: MONDAY,
    });
    expect(checkIn.doneText.value).toBe('Сделал');
    expect(checkIn.planText.value).toBe('Сделаю');
    expect(checkIn.blockersText?.value).toBe('Жду ревью');
    expect(checkIn.confidence.level).toBe(4);
  });

  it('is sent without blockers when there are none', () => {
    const answers = {
      doneText: CheckInText.create('Сделал'),
      planText: CheckInText.create('Сделаю'),
      blockersText: null,
      confidence: Confidence.of(4),
      linkedIssues: LinkedIssues.none(),
    };

    expect(aCheckIn({ answers }).blockersText).toBeNull();
  });

  it('is dated with the day of the organization, not with the day in UTC', () => {
    const checkIn = aCheckIn({ now: new Date('2027-01-10T21:30:00Z') });

    expect(checkIn.date.toString()).toBe('2027-01-11');
  });

  it('is not sent on a day that is not a working day', () => {
    expect(() => aCheckIn({ now: new Date('2027-01-10T09:00:00Z') })).toThrow(NotWorkingDayError);
  });

  it('is not sent to a sprint that is planned or completed', () => {
    expect(() => aCheckIn({ sprint: { id: 'sprint-1', isActive: false } })).toThrow(
      CheckInSprintNotActiveError,
    );
  });

  it('reports the inactive sprint before the non-working day', () => {
    const input = {
      sprint: { id: 'sprint-1', isActive: false },
      now: new Date('2027-01-10T09:00:00Z'),
    };

    expect(() => aCheckIn(input)).toThrow(CheckInSprintNotActiveError);
  });

  it('is sent to an active sprint even after its planned end, because only the status counts', () => {
    const checkIn = aCheckIn({ now: new Date('2027-03-01T07:00:00Z') });

    expect(checkIn.date.toString()).toBe('2027-03-01');
  });

  describe('with linked issues', () => {
    const answers = (blockersText: CheckInText | null) => ({
      doneText: CheckInText.create('Сделал'),
      planText: CheckInText.create('Сделаю'),
      blockersText,
      confidence: Confidence.of(4),
      linkedIssues: LinkedIssues.of(['issue-2', 'issue-1']),
    });

    it('keeps them next to the blockers text', () => {
      const checkIn = aCheckIn({ answers: answers(CheckInText.create('Жду доступ')) });

      expect(checkIn.linkedIssues.ids).toEqual(['issue-2', 'issue-1']);
    });

    it('is not sent without the blockers text, which is the reason of their block', () => {
      expect(() => aCheckIn({ answers: answers(null) })).toThrow(MissingBlockersTextError);
    });
  });

  describe('open for sending', () => {
    const calendar = new WorkingCalendar('Europe/Moscow', WorkingDays.default());
    const sprint = (isActive: boolean) => ({ id: 'sprint-1', isActive });

    it('is open on a working day of an active sprint', () => {
      expect(CheckIn.isOpen(sprint(true), calendar, MONDAY)).toBe(true);
    });

    it('is closed on a day that is not a working day', () => {
      expect(CheckIn.isOpen(sprint(true), calendar, new Date('2027-01-10T09:00:00Z'))).toBe(false);
    });

    it('is closed for a sprint that is not active', () => {
      expect(CheckIn.isOpen(sprint(false), calendar, MONDAY)).toBe(false);
    });
  });
});
