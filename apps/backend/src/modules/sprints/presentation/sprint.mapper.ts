import type { VelocityReport } from '../application/use-cases/get-velocity-report.use-case.js';
import {
  type ActiveSprintsResponse,
  type Sprint as SprintBody,
  type SprintBurndownResponse,
  type SprintHistoryResponse,
  type SprintOverviewResponse,
  type StartedSprintsResponse,
  activeSprintsResponseSchema,
  sprintBurndownResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
  startedSprintsResponseSchema,
  type VelocityReportResponse,
  velocityReportResponseSchema,
} from '@takt/contracts';
import type { ActiveSprintCard } from '../application/use-cases/get-active-sprint-cards.use-case.js';
import type { SprintBurndownReport } from '../application/use-cases/get-sprint-burndown.use-case.js';
import type {
  SprintOverview,
  SprintOverviewReport,
} from '../application/use-cases/get-sprint-overview.use-case.js';
import type { SprintDefaults } from '../application/use-cases/get-sprint-defaults.use-case.js';
import type { SprintScopeLogEntry } from '../application/sprint-scope-log-reader.js';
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

export function toVelocityReportBody(report: VelocityReport): VelocityReportResponse {
  return velocityReportResponseSchema.parse(report);
}

export function toStartedSprintsBody(sprints: Sprint[]): StartedSprintsResponse {
  return startedSprintsResponseSchema.parse({ sprints: sprints.map(toSprintBody) });
}

/** The project key makes the issue keys. */
function toScopeChangeBody({ change, issue, actor }: SprintScopeLogEntry, projectKey: string) {
  return {
    id: change.id,
    kind: change.kind,
    issue: { key: `${projectKey}-${issue.number}`, title: issue.title, deleted: issue.deleted },
    pointsBefore: change.pointsBefore,
    pointsAfter: change.pointsAfter,
    actor,
    occurredAt: change.occurredAt.toISOString(),
  };
}

export function toSprintBurndownBody(
  { sprint, burndown, scopeChanges }: SprintBurndownReport,
  projectKey: string,
): SprintBurndownResponse {
  return sprintBurndownResponseSchema.parse({
    sprint: toSprintBody(sprint),
    unit: burndown.unit,
    committed: burndown.committed,
    unestimatedIssues: burndown.unestimatedIssues,
    start: { date: burndown.start.date.toString(), remaining: burndown.start.remaining },
    today: burndown.today?.toString() ?? null,
    days: burndown.days.map((day) => ({ ...day, date: day.date.toString() })),
    scopeChanges: scopeChanges.map((entry) => ({
      ...toScopeChangeBody(entry, projectKey),
      date: entry.date.toString(),
    })),
  });
}

function toReportBody(report: SprintOverviewReport | null, projectKey: string) {
  if (report === null) {
    return null;
  }
  return {
    points: report.points,
    issues: report.issues.map(({ issue, committed, outcome, firstPoints, lastPoints }) => ({
      key: `${projectKey}-${issue.number}`,
      title: issue.title,
      deleted: issue.deleted,
      committed,
      outcome,
      firstPoints,
      lastPoints,
    })),
  };
}

/** Builds the body of the sprint page; the project key makes the issue keys. */
export function toSprintOverviewBody(
  { sprint, velocity, velocitySprints, progress, scopeChanges, report }: SprintOverview,
  projectKey: string,
): SprintOverviewResponse {
  return sprintOverviewResponseSchema.parse({
    sprint: toSprintBody(sprint),
    completedPoints: sprint.completedPoints,
    finalPulse: toPulseReadingBody(sprint.finalPulse),
    progress,
    velocity,
    velocitySprints,
    scopeChanges: scopeChanges.map((entry) => toScopeChangeBody(entry, projectKey)),
    report: toReportBody(report, projectKey),
  });
}

export function toSprintDefaultsBody(defaults: SprintDefaults) {
  return {
    number: defaults.number,
    startDate: defaults.period.start.toString(),
    endDate: defaults.period.end.toString(),
  };
}
