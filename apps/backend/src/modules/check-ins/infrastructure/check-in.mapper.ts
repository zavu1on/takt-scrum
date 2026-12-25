import type { CheckIn as CheckInRow } from '../../../generated/prisma/client.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { CheckInText } from '../domain/check-in-text.js';
import { CheckIn } from '../domain/check-in.js';
import { Confidence } from '../domain/confidence.js';
import { LinkedIssues } from '../domain/linked-issues.js';

export const checkInMapper = {
  toColumns(checkIn: CheckIn): CheckInRow {
    return {
      id: checkIn.id,
      organizationId: checkIn.organizationId,
      sprintId: checkIn.sprintId,
      userId: checkIn.userId,
      date: new Date(checkIn.date.toString()),
      doneText: checkIn.doneText.value,
      planText: checkIn.planText.value,
      blockersText: checkIn.blockersText?.value ?? null,
      confidence: checkIn.confidence.level,
      linkedIssueIds: [...checkIn.linkedIssues.ids],
      createdAt: checkIn.createdAt,
    };
  },

  /** A `date` column is read as midnight in UTC. */
  toDay(column: Date): CalendarDate {
    return CalendarDate.parse(column.toISOString().slice(0, 10));
  },

  toDomain(row: CheckInRow): CheckIn {
    return CheckIn.restore({
      id: row.id,
      organizationId: row.organizationId,
      sprintId: row.sprintId,
      userId: row.userId,
      date: checkInMapper.toDay(row.date),
      doneText: CheckInText.restore(row.doneText),
      planText: CheckInText.restore(row.planText),
      blockersText: row.blockersText === null ? null : CheckInText.restore(row.blockersText),
      confidence: Confidence.of(row.confidence),
      linkedIssues: LinkedIssues.restore(row.linkedIssueIds),
      createdAt: row.createdAt,
    });
  },
};
