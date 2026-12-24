import { z } from 'zod';
import { issueSummarySchema } from '../issues/issues.js';
import { sprintDateSchema } from '../sprints/sprints.js';

export const CHECK_IN_TEXT_MAX = 2000;

const checkInTextSchema = z.string().trim().min(1).max(CHECK_IN_TEXT_MAX);

export const CHECK_IN_CONFIDENCE_LEVELS = [1, 2, 3, 4, 5] as const;
export const checkInConfidenceSchema = z.literal(CHECK_IN_CONFIDENCE_LEVELS);
export type CheckInConfidence = z.infer<typeof checkInConfidenceSchema>;

export const createCheckInRequestSchema = z.strictObject({
  doneText: checkInTextSchema,
  planText: checkInTextSchema,
  blockersText: checkInTextSchema.nullable(),
  confidence: checkInConfidenceSchema,
});
export type CreateCheckInRequest = z.infer<typeof createCheckInRequestSchema>;

/** A stored check-in; `date` is the day in the organization time zone. */
export const checkInSchema = z.object({
  id: z.uuid(),
  sprintId: z.uuid(),
  date: sprintDateSchema,
  doneText: z.string(),
  planText: z.string(),
  blockersText: z.string().nullable(),
  confidence: checkInConfidenceSchema,
});
export type CheckIn = z.infer<typeof checkInSchema>;

/** The current user's check-in for today in a sprint. */
export const myCheckInResponseSchema = z.object({
  canCheckIn: z.boolean(),
  checkIn: checkInSchema.nullable(),
});
export type MyCheckInResponse = z.infer<typeof myCheckInResponseSchema>;

/** The issues the current user moved on the previous working day, to prefill the form. */
export const checkInDraftResponseSchema = z.object({
  issues: z.array(issueSummarySchema.pick({ key: true, title: true, status: true })),
});
export type CheckInDraftResponse = z.infer<typeof checkInDraftResponseSchema>;

export const CHECK_IN_STATES = ['available', 'sent'] as const;
export const checkInStateSchema = z.enum(CHECK_IN_STATES);
export type CheckInState = z.infer<typeof checkInStateSchema>;

/** Whether today's check-in of the current user is still open or already sent, per sprint. */
export const todayCheckInsResponseSchema = z.object({
  sprints: z.array(z.object({ sprintId: z.uuid(), state: checkInStateSchema })),
});
export type TodayCheckInsResponse = z.infer<typeof todayCheckInsResponseSchema>;

export const CHECK_IN_ERROR_CODES = ['CHECK_IN_ALREADY_SENT', 'CHECK_IN_NOT_WORKING_DAY'] as const;
export const checkInErrorCodeSchema = z.enum(CHECK_IN_ERROR_CODES);
export type CheckInErrorCode = z.infer<typeof checkInErrorCodeSchema>;
