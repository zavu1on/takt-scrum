import { z } from 'zod';
import { sprintScopeChangeSchema } from './sprint-overview.js';
import { sprintDateSchema, sprintSchema } from './sprints.js';

export const BURNDOWN_UNITS = ['points', 'issues'] as const;
export const burndownUnitSchema = z.enum(BURNDOWN_UNITS);
export type BurndownUnit = z.infer<typeof burndownUnitSchema>;

/** The active sprint first, then completed sprints from the last completed to the first. */
export const startedSprintsResponseSchema = z.object({
  sprints: z.array(sprintSchema),
});
export type StartedSprintsResponse = z.infer<typeof startedSprintsResponseSchema>;

/** The remaining work at the sprint start and the day of the start. */
export const burndownStartSchema = z.object({
  date: sprintDateSchema,
  remaining: z.int().nonnegative(),
});
export type BurndownStart = z.infer<typeof burndownStartSchema>;

export const burndownDaySchema = z.object({
  date: sprintDateSchema,
  working: z.boolean(),
  /** The planned remaining work at the end of the day; not rounded. */
  ideal: z.number().nonnegative(),
  /** The remaining work at the end of the day; null for a day the sprint has not reached. */
  remaining: z.int().nonnegative().nullable(),
});
export type BurndownDay = z.infer<typeof burndownDaySchema>;

/** A scope change with its day in the organization time zone. */
export const burndownScopeChangeSchema = sprintScopeChangeSchema.extend({ date: sprintDateSchema });
export type BurndownScopeChange = z.infer<typeof burndownScopeChangeSchema>;

export const sprintBurndownResponseSchema = z.object({
  sprint: sprintSchema,
  unit: burndownUnitSchema,
  /** The start of the ideal line, in the unit of the chart. */
  committed: z.int().nonnegative(),
  unestimatedIssues: z.int().nonnegative(),
  start: burndownStartSchema,
  /** Null for a completed sprint. */
  today: sprintDateSchema.nullable(),
  days: z.array(burndownDaySchema).nonempty(),
  /** From the oldest to the newest. */
  scopeChanges: z.array(burndownScopeChangeSchema),
});
export type SprintBurndownResponse = z.infer<typeof sprintBurndownResponseSchema>;
