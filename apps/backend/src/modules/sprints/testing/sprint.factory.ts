import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintGoal } from '../domain/sprint-goal.js';
import { SprintName } from '../domain/sprint-name.js';
import { SprintPeriod } from '../domain/sprint-period.js';
import type { SprintPulseReading } from '../domain/sprint-pulse-reading.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';
import { Sprint } from '../domain/sprint.js';

export interface ASprintOptions {
  id?: string;
  organizationId?: string;
  projectId?: string;
  number?: number;
  name?: string;
  status?: SprintStatuses;
  startDate?: string;
  endDate?: string;
  goal?: string | null;
  startedAt?: Date | null;
  committedPoints?: number | null;
  completedPoints?: number | null;
  completedAt?: Date | null;
  finalPulse?: SprintPulseReading | null;
}

/** Builds a stored sprint. Only the fields that matter to a test are set. */
export function aSprint(options: ASprintOptions = {}): Sprint {
  const number = options.number ?? 1;
  return Sprint.restore({
    id: options.id ?? `sprint-${number}`,
    organizationId: options.organizationId ?? 'org-1',
    projectId: options.projectId ?? 'project-1',
    number,
    name: SprintName.restore(options.name ?? `Спринт ${number}`),
    status: options.status ?? SprintStatuses.Planned,
    period: new SprintPeriod(
      CalendarDate.parse(options.startDate ?? '2027-01-04'),
      CalendarDate.parse(options.endDate ?? '2027-01-17'),
    ),
    goal:
      options.goal === undefined || options.goal === null ? null : SprintGoal.restore(options.goal),
    startedAt: options.startedAt ?? null,
    committedPoints: options.committedPoints ?? null,
    completedPoints: options.completedPoints ?? null,
    completedAt: options.completedAt ?? null,
    finalPulse: options.finalPulse ?? null,
  });
}
