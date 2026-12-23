import { z } from 'zod';
import { sprintProgressSchema } from './sprint-overview.js';
import { sprintSchema } from './sprints.js';

/** An active sprint with its project and the current progress of its issues. */
export const activeSprintSchema = z.object({
  project: z.object({ key: z.string(), name: z.string() }),
  sprint: sprintSchema,
  progress: sprintProgressSchema,
});
export type ActiveSprint = z.infer<typeof activeSprintSchema>;

export const activeSprintsResponseSchema = z.object({ sprints: z.array(activeSprintSchema) });
export type ActiveSprintsResponse = z.infer<typeof activeSprintsResponseSchema>;
