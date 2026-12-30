import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';

export const SPRINT_STATUSES = ['planned', 'active', 'completed'] as const;
export const sprintStatusSchema = z.enum(SPRINT_STATUSES);
export type SprintStatus = z.infer<typeof sprintStatusSchema>;

export const SPRINT_NAME_MAX = 64;
export const sprintNameSchema = storableTextSchema.trim().min(1).max(SPRINT_NAME_MAX);

/** A calendar day `YYYY-MM-DD` in the organization time zone. */
export const sprintDateSchema = z.iso.date();

export const SPRINT_GOAL_MAX = 500;
export const sprintGoalSchema = storableTextSchema.trim().min(1).max(SPRINT_GOAL_MAX);

export const sprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
  /** Set when the sprint starts; null for a planned sprint. */
  goal: z.string().nullable(),
  /** Story points of the sprint at the start; null for a planned sprint. */
  committedPoints: z.int().nonnegative().nullable(),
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

export const startSprintRequestSchema = z
  .strictObject({
    goal: sprintGoalSchema,
    startDate: sprintInputDateSchema,
    endDate: sprintInputDateSchema,
  })
  .refine((body) => body.endDate >= body.startDate, {
    path: ['endDate'],
    message: 'The end date must not be before the start date',
  });
export type StartSprintRequest = z.infer<typeof startSprintRequestSchema>;

export const sprintDefaultsResponseSchema = z.object({
  number: z.int().positive(),
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});
export type SprintDefaultsResponse = z.infer<typeof sprintDefaultsResponseSchema>;

export const SPRINT_ERROR_CODES = [
  'SPRINT_ENDS_BEFORE_START',
  'SPRINT_NOT_FOUND',
  'SPRINT_NOT_PLANNED',
  'SPRINT_NOT_ACTIVE',
  'ACTIVE_SPRINT_EXISTS',
  'SPRINT_HAS_NO_ISSUES',
  'SPRINT_NOT_STARTED',
  'SPRINT_TOO_LONG',
  'SPRINT_NOT_COMPLETED',
] as const;
export const sprintErrorCodeSchema = z.enum(SPRINT_ERROR_CODES);
export type SprintErrorCode = z.infer<typeof sprintErrorCodeSchema>;

export const completeSprintRequestSchema = z.discriminatedUnion('openIssuesTo', [
  z.strictObject({ openIssuesTo: z.literal('backlog') }),
  z.strictObject({ openIssuesTo: z.literal('next_sprint'), newSprintName: sprintNameSchema }),
]);
export type CompleteSprintRequest = z.infer<typeof completeSprintRequestSchema>;
