import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { newId } from '../../../../shared/domain/id.js';
import { CheckInText } from '../../domain/check-in-text.js';
import { CheckIn } from '../../domain/check-in.js';
import { Confidence } from '../../domain/confidence.js';
import { LinkedIssues } from '../../domain/linked-issues.js';
import { InMemoryCheckInRepository } from '../../testing/in-memory-check-in.repository.js';
import { ListSprintConfidenceUseCase } from './list-sprint-confidence.use-case.js';

describe('ListSprintConfidenceUseCase', () => {
  let checkIns: InMemoryCheckInRepository;
  let listConfidence: ListSprintConfidenceUseCase;

  const send = (userId: string, date: string, level: number, sprintId = 'sprint-1') =>
    checkIns.add(
      CheckIn.restore({
        id: newId(),
        organizationId: 'org-1',
        sprintId,
        userId,
        date: CalendarDate.parse(date),
        doneText: CheckInText.create('Сделал'),
        planText: CheckInText.create('Сделаю'),
        blockersText: null,
        confidence: Confidence.of(level),
        linkedIssues: LinkedIssues.none(),
        createdAt: new Date(`${date}T07:00:00Z`),
      }),
    );

  const list = async (from: string, to: string) => {
    const reports = await listConfidence.execute({
      sprintId: 'sprint-1',
      from: CalendarDate.parse(from),
      to: CalendarDate.parse(to),
    });
    return reports
      .map(({ userId, date, confidence }) => `${userId} ${date.toString()} ${confidence.level}`)
      .toSorted();
  };

  beforeEach(() => {
    checkIns = new InMemoryCheckInRepository();
    listConfidence = new ListSprintConfidenceUseCase(checkIns);
  });

  it('gives the author, day and confidence of the check-ins of the window, both ends included', async () => {
    await send('boris', '2027-01-07', 1);
    await send('boris', '2027-01-08', 4);
    await send('boris', '2027-01-11', 2);
    await send('anna', '2027-01-11', 3);
    await send('anna', '2027-01-12', 5);
    await send('anna', '2027-01-11', 5, 'sprint-2');

    expect(await list('2027-01-08', '2027-01-11')).toEqual([
      'anna 2027-01-11 3',
      'boris 2027-01-08 4',
      'boris 2027-01-11 2',
    ]);
  });

  it('gives nothing when the only check-in is before the window', async () => {
    await send('boris', '2027-01-07', 1);

    expect(await list('2027-01-11', '2027-01-12')).toEqual([]);
  });
});
