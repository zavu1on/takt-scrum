import { z } from 'zod';
import { issueUserSchema, storyPointsSchema } from '../issues/issues.js';
import { pulseReadingSchema } from '../pulse/pulse-reading.js';
import { sprintReportSchema } from './sprint-report.js';
import { sprintSchema } from './sprints.js';

export const SPRINT_SCOPE_CHANGE_KINDS = ['added', 'removed', 'estimate_changed'] as const;
export const sprintScopeChangeKindSchema = z.enum(SPRINT_SCOPE_CHANGE_KINDS);
export type SprintScopeChangeKind = z.infer<typeof sprintScopeChangeKindSchema>;

export const sprintScopeChangeSchema = z.object({
  id: z.uuid(),
  kind: sprintScopeChangeKindSchema,
  issue: z.object({ key: z.string(), title: z.string(), deleted: z.boolean() }),
  pointsBefore: storyPointsSchema.nullable(),
  pointsAfter: storyPointsSchema.nullable(),
  actor: issueUserSchema.nullable(),
  occurredAt: z.string(),
});
export type SprintScopeChange = z.infer<typeof sprintScopeChangeSchema>;

/** Current state of the sprint issues. Unestimated issues add no points. */
export const sprintProgressSchema = z.object({
  issues: z.int().nonnegative(),
  doneIssues: z.int().nonnegative(),
  points: z.int().nonnegative(),
  donePoints: z.int().nonnegative(),
  unestimatedIssues: z.int().nonnegative(),
});
export type SprintProgress = z.infer<typeof sprintProgressSchema>;

export const sprintOverviewResponseSchema = z.object({
  sprint: sprintSchema,
  completedPoints: z.int().nonnegative().nullable(),
  /** Null until the sprint is completed, and for a sprint completed without a saved pulse. */
  finalPulse: pulseReadingSchema.nullable(),
  /** Null for a completed sprint: its open issues have left it. */
  progress: sprintProgressSchema.nullable(),
  /** Null until the sprint is completed. */
  report: sprintReportSchema.nullable(),
  /** Average completed points, not rounded, as in the backlog. */
  velocity: z.number().nonnegative().nullable(),
  /** The number of completed sprints behind `velocity`. */
  velocitySprints: z.int().nonnegative(),
  /** From the newest to the oldest. */
  scopeChanges: z.array(sprintScopeChangeSchema),
});
export type SprintOverviewResponse = z.infer<typeof sprintOverviewResponseSchema>;
