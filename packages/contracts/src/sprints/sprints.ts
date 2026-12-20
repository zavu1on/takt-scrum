import { z } from 'zod';

export const SPRINT_STATUSES = ['planned', 'active', 'completed'] as const;
export const sprintStatusSchema = z.enum(SPRINT_STATUSES);
export type SprintStatus = z.infer<typeof sprintStatusSchema>;

export const SPRINT_NAME_MAX = 64;
export const sprintNameSchema = z.string().trim().min(1).max(SPRINT_NAME_MAX);

/** A calendar day `YYYY-MM-DD` in the organization time zone. */
export const sprintDateSchema = z.iso.date();

export const sprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});
export type Sprint = z.infer<typeof sprintSchema>;

/**
 * The latest date a sprint may start or end on. The default start of the next sprint is the
 * latest end plus one day, so the limit keeps that date in a 4-digit year.
 */
export const SPRINT_DATE_MAX = '2999-12-31';

const sprintInputDateSchema = sprintDateSchema.refine((date) => date <= SPRINT_DATE_MAX, {
  message: `The date must not be after ${SPRINT_DATE_MAX}`,
});

/** ISO dates compare as strings, so the end may not sort before the start. */
export const createSprintRequestSchema = z
  .strictObject({
    name: sprintNameSchema,
    startDate: sprintInputDateSchema,
    endDate: sprintInputDateSchema,
  })
  .refine((body) => body.endDate >= body.startDate, {
    path: ['endDate'],
    message: 'The end date must not be before the start date',
  });
export type CreateSprintRequest = z.infer<typeof createSprintRequestSchema>;

export const sprintDefaultsResponseSchema = z.object({
  number: z.int().positive(),
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});
export type SprintDefaultsResponse = z.infer<typeof sprintDefaultsResponseSchema>;

export const SPRINT_ERROR_CODES = ['SPRINT_ENDS_BEFORE_START'] as const;
export const sprintErrorCodeSchema = z.enum(SPRINT_ERROR_CODES);
export type SprintErrorCode = z.infer<typeof sprintErrorCodeSchema>;
