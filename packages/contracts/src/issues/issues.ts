import { z } from 'zod';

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
export const issueTitleSchema = z.string().trim().min(1).max(ISSUE_TITLE_MAX);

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

export const issueSummarySchema = z.object({
  id: z.uuid(),
  key: z.string(),
  number: z.int().positive(),
  type: issueTypeSchema,
  title: z.string(),
  status: issueStatusSchema,
  priority: issuePrioritySchema,
  storyPoints: storyPointsSchema.nullable(),
});
export type IssueSummary = z.infer<typeof issueSummarySchema>;

export const BACKLOG_SECTION_KINDS = ['backlog'] as const;
export const backlogSectionKindSchema = z.enum(BACKLOG_SECTION_KINDS);
export type BacklogSectionKind = z.infer<typeof backlogSectionKindSchema>;

export const backlogSectionSchema = z.object({
  kind: backlogSectionKindSchema,
  issues: z.array(issueSummarySchema),
});
export type BacklogSection = z.infer<typeof backlogSectionSchema>;

export const backlogResponseSchema = z.object({
  sections: z.array(backlogSectionSchema),
});
export type BacklogResponse = z.infer<typeof backlogResponseSchema>;

/**
 * Moves an issue right after the anchor issue. The key is required:
 * `null` puts the issue at the top of the backlog.
 */
export const moveIssueRequestSchema = z.strictObject({
  afterIssueId: z.uuid().nullable(),
});
export type MoveIssueRequest = z.infer<typeof moveIssueRequestSchema>;

export const ISSUE_ERROR_CODES = [
  'EPIC_CANNOT_BE_ESTIMATED',
  'ISSUE_NOT_FOUND',
  'ANCHOR_ISSUE_NOT_FOUND',
  'ISSUE_CANNOT_FOLLOW_ITSELF',
] as const;
export const issueErrorCodeSchema = z.enum(ISSUE_ERROR_CODES);
export type IssueErrorCode = z.infer<typeof issueErrorCodeSchema>;
