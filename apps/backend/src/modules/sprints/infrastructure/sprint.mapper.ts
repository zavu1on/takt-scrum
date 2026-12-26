import type { Sprint as SprintRow } from '../../../generated/prisma/client.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintGoal } from '../domain/sprint-goal.js';
import { SprintName } from '../domain/sprint-name.js';
import { SprintPeriod } from '../domain/sprint-period.js';
import { SprintPulseReading, type SprintPulseZones } from '../domain/sprint-pulse-reading.js';
import type { SprintStatuses } from '../domain/sprint-statuses.js';
import { Sprint } from '../domain/sprint.js';

/** Converts between database rows and the `Sprint` aggregate. */
export const sprintMapper = {
  toDomain(row: SprintRow): Sprint {
    return Sprint.restore({
      id: row.id,
      organizationId: row.organizationId,
      projectId: row.projectId,
      number: row.number,
      name: SprintName.restore(row.name),
      // The Prisma enum and the domain enum hold the same literal values.
      status: row.status as SprintStatuses,
      period: new SprintPeriod(fromDbDate(row.startDate), fromDbDate(row.endDate)),
      goal: row.goal === null ? null : SprintGoal.restore(row.goal),
      startedAt: row.startedAt,
      committedPoints: row.committedPoints,
      completedPoints: row.completedPoints,
      completedAt: row.completedAt,
      // The database keeps both columns set or both empty.
      finalPulse:
        row.finalPulseScore === null
          ? null
          : SprintPulseReading.restore(row.finalPulseScore, row.finalPulseZone as SprintPulseZones),
    });
  },

  toColumns(sprint: Sprint) {
    return {
      id: sprint.id,
      organizationId: sprint.organizationId,
      projectId: sprint.projectId,
      number: sprint.number,
      name: sprint.name.value,
      status: sprint.status,
      startDate: toDbDate(sprint.period.start),
      endDate: toDbDate(sprint.period.end),
    };
  },

  /** The columns that a completion changes. */
  toCompletionColumns(sprint: Sprint) {
    return {
      status: sprint.status,
      completedAt: sprint.completedAt,
      completedPoints: sprint.completedPoints,
      finalPulseScore: sprint.finalPulse?.score ?? null,
      finalPulseZone: sprint.finalPulse?.zone ?? null,
    };
  },

  /** The columns that a start changes. */
  toStartColumns(sprint: Sprint) {
    return {
      status: sprint.status,
      goal: sprint.goal?.value ?? null,
      startDate: toDbDate(sprint.period.start),
      endDate: toDbDate(sprint.period.end),
      startedAt: sprint.startedAt,
      committedPoints: sprint.committedPoints,
    };
  },
};

/** A `@db.Date` column comes as a `Date` at UTC midnight, so the ISO text keeps the day. */
function fromDbDate(date: Date): CalendarDate {
  return CalendarDate.parse(date.toISOString().slice(0, 10));
}

function toDbDate(date: CalendarDate): Date {
  return new Date(`${date.toString()}T00:00:00.000Z`);
}
