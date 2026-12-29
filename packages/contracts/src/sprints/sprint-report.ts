import { z } from 'zod';
import { storyPointsSchema } from '../issues/issues.js';

export const SPRINT_ISSUE_OUTCOMES = ['done', 'carried_over', 'removed'] as const;
export const sprintIssueOutcomeSchema = z.enum(SPRINT_ISSUE_OUTCOMES);
export type SprintIssueOutcome = z.infer<typeof sprintIssueOutcomeSchema>;

export const sprintReportSchema = z.object({
  points: z.object({
    committed: z.int().nonnegative(),
    added: z.int().nonnegative(),
    estimateChange: z.int(),
    completed: z.int().nonnegative(),
    carriedOver: z.int().nonnegative(),
    removed: z.int().nonnegative(),
  }),
  issues: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      deleted: z.boolean(),
      committed: z.boolean(),
      outcome: sprintIssueOutcomeSchema,
      firstPoints: storyPointsSchema.nullable(),
      lastPoints: storyPointsSchema.nullable(),
    }),
  ),
});
export type SprintReport = z.infer<typeof sprintReportSchema>;
