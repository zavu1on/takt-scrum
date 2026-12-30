import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';
import { blockReasonSchema, issueSummarySchema, issueUserSchema } from '../issues/issues.js';
import { sprintDateSchema } from '../sprints/sprints.js';

export const CHECK_IN_TEXT_MAX = 2000;

const checkInTextSchema = storableTextSchema.trim().min(1).max(CHECK_IN_TEXT_MAX);

export const CHECK_IN_CONFIDENCE_LEVELS = [1, 2, 3, 4, 5] as const;
export const checkInConfidenceSchema = z.literal(CHECK_IN_CONFIDENCE_LEVELS);
export type CheckInConfidence = z.infer<typeof checkInConfidenceSchema>;

export const CHECK_IN_LINKED_ISSUES_MAX = 10;

/** With linked issues, the blockers text becomes their block reason, so it must fit one. */
export const createCheckInRequestSchema = z
  .strictObject({
    doneText: checkInTextSchema,
    planText: checkInTextSchema,
    blockersText: checkInTextSchema.nullable(),
    confidence: checkInConfidenceSchema,
    linkedIssueIds: z
      .array(z.uuid().toLowerCase())
      .max(CHECK_IN_LINKED_ISSUES_MAX)
      .refine((ids) => new Set(ids).size === ids.length, 'Linked issues must be unique')
      .default([]),
  })
  .refine(
    (body) =>
      body.linkedIssueIds.length === 0 || blockReasonSchema.safeParse(body.blockersText).success,
    { path: ['blockersText'], message: 'Linked issues need a blockers text that fits a reason' },
  );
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
  // In the order of choice; deleted issues are left out.
  linkedIssues: z.array(z.object({ id: z.uuid(), key: z.string(), title: z.string() })),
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

/** A mean of confidence levels, not rounded. */
export const averageConfidenceSchema = z.number().min(1).max(5);
export type AverageConfidence = z.infer<typeof averageConfidenceSchema>;

/** A check-in of today; `author` is `null` when the account was deleted. */
export const checkInDigestEntrySchema = z.object({
  author: issueUserSchema.nullable(),
  checkIn: checkInSchema,
});
export type CheckInDigestEntry = z.infer<typeof checkInDigestEntrySchema>;

export const confidenceTrendDaySchema = z.object({
  date: sprintDateSchema,
  averageConfidence: averageConfidenceSchema.nullable(),
});
export type ConfidenceTrendDay = z.infer<typeof confidenceTrendDaySchema>;

/** The team digest of an active sprint; `date` is today in the organization time zone. */
export const checkInDigestResponseSchema = z.object({
  date: sprintDateSchema,
  isWorkingDay: z.boolean(),
  checkIns: z.array(checkInDigestEntrySchema),
  missing: z.array(issueUserSchema),
  averageConfidence: averageConfidenceSchema.nullable(),
  trend: z.array(confidenceTrendDaySchema),
});
export type CheckInDigestResponse = z.infer<typeof checkInDigestResponseSchema>;

export const CHECK_IN_STATES = ['available', 'sent'] as const;
export const checkInStateSchema = z.enum(CHECK_IN_STATES);
export type CheckInState = z.infer<typeof checkInStateSchema>;

/** Whether today's check-in of the current user is still open or already sent, per sprint. */
export const todayCheckInsResponseSchema = z.object({
  sprints: z.array(z.object({ sprintId: z.uuid(), state: checkInStateSchema })),
});
export type TodayCheckInsResponse = z.infer<typeof todayCheckInsResponseSchema>;

export const CHECK_IN_ERROR_CODES = [
  'CHECK_IN_ALREADY_SENT',
  'CHECK_IN_NOT_WORKING_DAY',
  'CHECK_IN_ISSUES_UNAVAILABLE',
] as const;
export const checkInErrorCodeSchema = z.enum(CHECK_IN_ERROR_CODES);
export type CheckInErrorCode = z.infer<typeof checkInErrorCodeSchema>;

/** `details` of `CHECK_IN_ISSUES_UNAVAILABLE`: every issue of the request that cannot be blocked. */
export const checkInIssuesUnavailableDetailsSchema = z.object({
  issueIds: z.array(z.uuid()).min(1),
});
export type CheckInIssuesUnavailableDetails = z.infer<typeof checkInIssuesUnavailableDetailsSchema>;
