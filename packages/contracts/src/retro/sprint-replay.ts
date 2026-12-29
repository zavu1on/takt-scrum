import { z } from 'zod';
import { confidenceTrendDaySchema } from '../check-ins/check-ins.js';
import { issueAgingSchema } from '../issues/board.js';
import { pulseCardiogramDaySchema } from '../pulse/pulse.js';
import { sprintDateSchema } from '../sprints/sprints.js';

/** The most issues one list of the replay holds. */
export const SPRINT_REPLAY_ISSUES_MAX = 5;

const replayIssueSchema = z.object({
  key: z.string(),
  title: z.string(),
  deleted: z.boolean(),
});

/** The facts of a completed sprint, shown above its retro board. */
export const sprintReplayResponseSchema = z.object({
  completedOn: sprintDateSchema,
  /** Null when no day of the sprint has a Pulse score. */
  cardiogram: z.object({ days: z.array(pulseCardiogramDaySchema).min(1) }).nullable(),
  confidenceTrend: z.array(confidenceTrendDaySchema),
  stalled: z.object({
    /** The limit of working days without a status change that makes an issue stalled. */
    quietDays: z.int().min(1),
    /** All issues that fit the list, not only the ones in it. */
    total: z.int().nonnegative(),
    issues: z
      .array(replayIssueSchema.extend({ aging: issueAgingSchema }))
      .max(SPRINT_REPLAY_ISSUES_MAX),
  }),
  blocked: z.object({
    total: z.int().nonnegative(),
    issues: z
      .array(replayIssueSchema.extend({ days: z.int().min(1) }))
      .max(SPRINT_REPLAY_ISSUES_MAX),
  }),
});
export type SprintReplayResponse = z.infer<typeof sprintReplayResponseSchema>;
