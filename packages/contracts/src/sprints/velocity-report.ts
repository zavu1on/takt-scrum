import { z } from 'zod';

export const velocityReportSprintSchema = z.object({
  number: z.int().positive(),
  name: z.string(),
  committedPoints: z.int().nonnegative(),
  completedPoints: z.int().nonnegative(),
});
export type VelocityReportSprint = z.infer<typeof velocityReportSprintSchema>;

export const velocityReportResponseSchema = z.object({
  /** At most the last six completed sprints, from the earliest completed to the latest. */
  sprints: z.array(velocityReportSprintSchema).max(6),
  /** Average completed points of these sprints, not rounded; null when there are none. */
  average: z.number().nonnegative().nullable(),
});
export type VelocityReportResponse = z.infer<typeof velocityReportResponseSchema>;
