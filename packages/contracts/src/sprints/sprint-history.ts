import { z } from 'zod';
import { pulseReadingSchema } from '../pulse/pulse-reading.js';
import { sprintSchema } from './sprints.js';

export const sprintHistoryItemSchema = z.object({
  sprint: sprintSchema,
  completedPoints: z.int().nonnegative().nullable(),
  /** Null for a sprint completed without a saved pulse. */
  finalPulse: pulseReadingSchema.nullable(),
});
export type SprintHistoryItem = z.infer<typeof sprintHistoryItemSchema>;

/** Completed sprints, from the last completed to the first. */
export const sprintHistoryResponseSchema = z.object({
  sprints: z.array(sprintHistoryItemSchema),
});
export type SprintHistoryResponse = z.infer<typeof sprintHistoryResponseSchema>;
