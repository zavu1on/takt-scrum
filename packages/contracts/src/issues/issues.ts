import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';
import { labelSchema } from './labels.js';
import { richTextDocSchema } from './rich-text.js';
import { sprintSchema, sprintStatusSchema } from '../sprints/sprints.js';

export const ISSUE_TYPES = ['epic', 'story', 'task', 'bug'] as const;
export const issueTypeSchema = z.enum(ISSUE_TYPES);
export type IssueType = z.infer<typeof issueTypeSchema>;

export const ISSUE_STATUSES = ['backlog', 'todo', 'in_progress', 'review', 'done'] as const;
export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export type IssueStatus = z.infer<typeof issueStatusSchema>;

export const ISSUE_PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;
export const issuePrioritySchema = z.enum(ISSUE_PRIORITIES);
export type IssuePriority = z.infer<typeof issuePrioritySchema>;

export const STORY_POINTS_SCALE = [1, 2, 3, 5, 8, 13, 21] as const;
export const storyPointsSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(5),
  z.literal(8),
  z.literal(13),
  z.literal(21),
]);
export type StoryPoints = z.infer<typeof storyPointsSchema>;

export const ISSUE_TITLE_MAX = 255;
export const issueTitleSchema = storableTextSchema.trim().min(1).max(ISSUE_TITLE_MAX);

/**
 * Epic with an estimate is rejected by the domain, not here, so the API
 * answers with EPIC_CANNOT_BE_ESTIMATED instead of a generic validation error.
 */
export const createIssueRequestSchema = z.strictObject({
  type: issueTypeSchema,
  title: issueTitleSchema,
  storyPoints: storyPointsSchema.nullable().optional(),
});
export type CreateIssueRequest = z.infer<typeof createIssueRequestSchema>;

export const BLOCK_REASON_MAX = 500;
export const blockReasonSchema = storableTextSchema.trim().min(1).max(BLOCK_REASON_MAX);

/** Issue that blocks another one. Same shape as the epic reference. */
export const issueBlockingIssueSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  title: z.string(),
});
export type IssueBlockingIssue = z.infer<typeof issueBlockingIssueSchema>;

/** Block of an issue. `blockingIssue` is null when the reason has no linked issue. */
export const issueBlockerSchema = z.object({
  reason: z.string(),
  blockingIssue: issueBlockingIssueSchema.nullable(),
});
export type IssueBlocker = z.infer<typeof issueBlockerSchema>;

/** Replaces the whole block. The link key is required: `null` means no linked issue. */
export const blockIssueRequestSchema = z.strictObject({
  reason: blockReasonSchema,
  blockingIssueId: z.uuid().nullable(),
});
export type BlockIssueRequest = z.infer<typeof blockIssueRequestSchema>;

export const issueSummarySchema = z.object({
  id: z.uuid(),
  key: z.string(),
  number: z.int().positive(),
  type: issueTypeSchema,
  title: z.string(),
  status: issueStatusSchema,
  priority: issuePrioritySchema,
  storyPoints: storyPointsSchema.nullable(),
  blocker: issueBlockerSchema.nullable(),
});
export type IssueSummary = z.infer<typeof issueSummarySchema>;

export const ACCEPTANCE_CRITERION_MAX = 500;
export const ACCEPTANCE_CRITERIA_MAX_ITEMS = 50;
export const ISSUE_LABELS_MAX = 10;

export const acceptanceCriterionSchema = z.strictObject({
  text: storableTextSchema.trim().min(1).max(ACCEPTANCE_CRITERION_MAX),
  done: z.boolean(),
});
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>;

export const issueUserSchema = z.object({
  userId: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
});
export type IssueUser = z.infer<typeof issueUserSchema>;

export const issueEpicSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  title: z.string(),
});
export type IssueEpic = z.infer<typeof issueEpicSchema>;

/** The sprint an issue belongs to now, as the card shows it. */
export const issueSprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
});
export type IssueSprint = z.infer<typeof issueSprintSchema>;

/**
 * Full issue card. `reporter` is null when the author deleted the account.
 * `sprint` is null for an issue in the backlog.
 */
export const issueDetailSchema = issueSummarySchema.extend({
  description: richTextDocSchema.nullable(),
  acceptanceCriteria: z.array(acceptanceCriterionSchema),
  assignee: issueUserSchema.nullable(),
  reporter: issueUserSchema.nullable(),
  epic: issueEpicSchema.nullable(),
  labels: z.array(labelSchema),
  sprint: issueSprintSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IssueDetail = z.infer<typeof issueDetailSchema>;

/**
 * Partial update: only sent fields change, and `null` clears a nullable field.
 * Epic rules (estimate, epic of an epic) are checked by the domain, not here.
 */
export const updateIssueRequestSchema = z
  .strictObject({
    title: issueTitleSchema.optional(),
    description: richTextDocSchema.nullable().optional(),
    acceptanceCriteria: z
      .array(acceptanceCriterionSchema)
      .max(ACCEPTANCE_CRITERIA_MAX_ITEMS)
      .optional(),
    type: issueTypeSchema.optional(),
    status: issueStatusSchema.optional(),
    priority: issuePrioritySchema.optional(),
    storyPoints: storyPointsSchema.nullable().optional(),
    assigneeId: z.uuid().nullable().optional(),
    epicId: z.uuid().nullable().optional(),
    labelIds: z.array(z.uuid()).max(ISSUE_LABELS_MAX).optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'At least one field must be provided',
  });
export type UpdateIssueRequest = z.infer<typeof updateIssueRequestSchema>;

export const BACKLOG_SECTION_KINDS = ['sprint', 'backlog'] as const;
export const backlogSectionKindSchema = z.enum(BACKLOG_SECTION_KINDS);
export type BacklogSectionKind = z.infer<typeof backlogSectionKindSchema>;

/** A backlog row: the issue summary plus the fields the backlog filters need. */
export const backlogIssueSchema = issueSummarySchema.extend({
  // User ids come from Better Auth, like issueUserSchema.userId.
  assigneeId: z.string().nullable(),
  epicId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  ready: z.boolean(),
});
export type BacklogIssue = z.infer<typeof backlogIssueSchema>;

/** A planned sprint with its issues. */
export const sprintBacklogSectionSchema = z.object({
  kind: z.literal('sprint'),
  sprint: sprintSchema,
  issues: z.array(backlogIssueSchema),
});
export type SprintBacklogSection = z.infer<typeof sprintBacklogSectionSchema>;

export const productBacklogSectionSchema = z.object({
  kind: z.literal('backlog'),
  issues: z.array(backlogIssueSchema),
});
export type ProductBacklogSection = z.infer<typeof productBacklogSectionSchema>;

export const backlogSectionSchema = z.discriminatedUnion('kind', [
  sprintBacklogSectionSchema,
  productBacklogSectionSchema,
]);
export type BacklogSection = z.infer<typeof backlogSectionSchema>;

/**
 * `velocity` is the average completed points of the last three completed sprints,
 * not rounded; null before the first completed sprint.
 * `velocitySprints` is the number of sprints behind that average.
 */
export const backlogResponseSchema = z.object({
  sections: z.array(backlogSectionSchema),
  velocity: z.number().nonnegative().nullable(),
  velocitySprints: z.int().nonnegative(),
});
export type BacklogResponse = z.infer<typeof backlogResponseSchema>;

/**
 * Moves an issue right after the anchor issue. The key is required:
 * `null` puts the issue at the top of the section.
 * `sprintId: null`, or no field, means the backlog section.
 */
export const moveIssueRequestSchema = z.strictObject({
  sprintId: z.uuid().nullable().default(null),
  afterIssueId: z.uuid().nullable(),
});
export type MoveIssueRequest = z.infer<typeof moveIssueRequestSchema>;

export const ISSUE_ERROR_CODES = [
  'EPIC_CANNOT_BE_ESTIMATED',
  'ISSUE_NOT_FOUND',
  'ANCHOR_ISSUE_NOT_FOUND',
  'ISSUE_CANNOT_FOLLOW_ITSELF',
  'EPIC_CANNOT_HAVE_EPIC',
  'EPIC_HAS_CHILDREN',
  'EPIC_NOT_FOUND',
  'ASSIGNEE_NOT_ELIGIBLE',
  'LABEL_NOT_FOUND',
  'LABEL_NAME_TAKEN',
  'COMMENT_NOT_FOUND',
  'COMMENT_NOT_AUTHOR',
  'BLOCKING_ISSUE_NOT_FOUND',
  'SPRINT_NOT_FOUND',
  'SPRINT_NOT_PLANNED',
  'EPIC_CANNOT_BE_IN_SPRINT',
  'ISSUE_NOT_ON_BOARD',
] as const;
export const issueErrorCodeSchema = z.enum(ISSUE_ERROR_CODES);
export type IssueErrorCode = z.infer<typeof issueErrorCodeSchema>;
