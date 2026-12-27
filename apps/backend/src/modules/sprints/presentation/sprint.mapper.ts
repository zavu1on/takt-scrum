import {
  type ActiveSprintsResponse,
  type Sprint as SprintBody,
  type SprintHistoryResponse,
  type SprintOverviewResponse,
  activeSprintsResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
} from '@takt/contracts';
import type { ActiveSprintCard } from '../application/use-cases/get-active-sprint-cards.use-case.js';
import type { SprintOverview } from '../application/use-cases/get-sprint-overview.use-case.js';
import type { SprintDefaults } from '../application/use-cases/get-sprint-defaults.use-case.js';
import type { SprintPulseReading } from '../domain/sprint-pulse-reading.js';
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

function toPulseReadingBody(reading: SprintPulseReading | null) {
  return reading === null ? null : { score: reading.score, zone: reading.zone };
}

export function toActiveSprintsBody(cards: ActiveSprintCard[]): ActiveSprintsResponse {
  return activeSprintsResponseSchema.parse({
    sprints: cards.map(({ project, sprint, progress, pulse }) => ({
      project,
      sprint: toSprintBody(sprint),
      progress,
      pulse: toPulseReadingBody(pulse),
    })),
  });
}

export function toSprintHistoryBody(sprints: Sprint[]): SprintHistoryResponse {
  return sprintHistoryResponseSchema.parse({
    sprints: sprints.map((sprint) => ({
      sprint: toSprintBody(sprint),
      completedPoints: sprint.completedPoints,
      finalPulse: toPulseReadingBody(sprint.finalPulse),
    })),
  });
}

/** Builds the body of the sprint page; the project key makes the issue keys. */
export function toSprintOverviewBody(
  { sprint, velocity, progress, scopeChanges }: SprintOverview,
  projectKey: string,
): SprintOverviewResponse {
  return sprintOverviewResponseSchema.parse({
    sprint: toSprintBody(sprint),
    completedPoints: sprint.completedPoints,
    finalPulse: toPulseReadingBody(sprint.finalPulse),
    progress,
    velocity,
    scopeChanges: scopeChanges.map(({ change, issue, actor }) => ({
      id: change.id,
      kind: change.kind,
      issue: { key: `${projectKey}-${issue.number}`, title: issue.title, deleted: issue.deleted },
      pointsBefore: change.pointsBefore,
      pointsAfter: change.pointsAfter,
      actor,
      occurredAt: change.occurredAt.toISOString(),
    })),
  });
}

export function toSprintDefaultsBody(defaults: SprintDefaults) {
  return {
    number: defaults.number,
    startDate: defaults.period.start.toString(),
    endDate: defaults.period.end.toString(),
  };
}
