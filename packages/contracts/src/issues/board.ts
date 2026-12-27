import { z } from 'zod';
import { sprintSchema } from '../sprints/sprints.js';
import { issueSummarySchema, issueUserSchema } from './issues.js';
import { labelSchema } from './labels.js';

/** How far an issue is past the limit of working days without a status change. */
export const ISSUE_AGING_LEVELS = ['low', 'medium', 'high'] as const;
export const issueAgingLevelSchema = z.enum(ISSUE_AGING_LEVELS);
export type IssueAgingLevel = z.infer<typeof issueAgingLevelSchema>;

export const issueAgingSchema = z.object({
  days: z.int().min(1),
  level: issueAgingLevelSchema,
});
export type IssueAging = z.infer<typeof issueAgingSchema>;

/** A card on the sprint board: the issue summary with its assignee and labels. */
export const boardIssueSchema = issueSummarySchema.extend({
  assignee: issueUserSchema.nullable(),
  labels: z.array(labelSchema),
  epicId: z.uuid().nullable(),
  aging: issueAgingSchema.nullable(),
});
export type BoardIssue = z.infer<typeof boardIssueSchema>;

/** `sprint` is null when the project has no active sprint. */
export const boardResponseSchema = z.object({
  sprint: sprintSchema.nullable(),
  issues: z.array(boardIssueSchema),
});
export type BoardResponse = z.infer<typeof boardResponseSchema>;

/** Board columns. `backlog` and `closed` are not columns: an issue cannot be moved to them here. */
export const BOARD_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const;
export const boardStatusSchema = z.enum(BOARD_STATUSES);
export type BoardStatus = z.infer<typeof boardStatusSchema>;

export const moveIssueOnBoardRequestSchema = z.strictObject({
  status: boardStatusSchema,
});
export type MoveIssueOnBoardRequest = z.infer<typeof moveIssueOnBoardRequestSchema>;
