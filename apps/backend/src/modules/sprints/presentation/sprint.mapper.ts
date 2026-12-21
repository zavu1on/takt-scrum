import type { Sprint as SprintBody } from '@takt/contracts';
import type { SprintDefaults } from '../application/use-cases/get-sprint-defaults.use-case.js';
import type { Sprint } from '../domain/sprint.js';

export function toSprintBody(sprint: Sprint): SprintBody {
  return {
    id: sprint.id,
    number: sprint.number,
    name: sprint.name.value,
    status: sprint.status,
    goal: sprint.goal?.value ?? null,
    committedPoints: sprint.committedPoints,
    startDate: sprint.period.start.toString(),
    endDate: sprint.period.end.toString(),
  };
}

export function toSprintDefaultsBody(defaults: SprintDefaults) {
  return {
    number: defaults.number,
    startDate: defaults.period.start.toString(),
    endDate: defaults.period.end.toString(),
  };
}
