import { z } from 'zod';
import { commentAuthorSchema } from './comments.js';
import {
  issueBlockerSchema,
  issueEpicSchema,
  issuePrioritySchema,
  issueStatusSchema,
  issueTypeSchema,
  storyPointsSchema,
} from './issues.js';
import { labelSchema } from './labels.js';

/** Author of a history entry. Same shape as a comment author. */
export const issueHistoryActorSchema = commentAuthorSchema;
export type IssueHistoryActor = z.infer<typeof issueHistoryActorSchema>;

/** Assignee in a history entry. `name` is null when the user has no record in the directory. */
export const issueHistoryAssigneeSchema = z
  .object({
    userId: z.string(),
    name: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  })
  .nullable();
export type IssueHistoryAssignee = z.infer<typeof issueHistoryAssigneeSchema>;

/** One changed field. Description and acceptance criteria carry no values on purpose. */
export const issueHistoryChangeSchema = z.discriminatedUnion('field', [
  z.strictObject({ field: z.literal('title'), from: z.string(), to: z.string() }),
  z.strictObject({ field: z.literal('type'), from: issueTypeSchema, to: issueTypeSchema }),
  z.strictObject({ field: z.literal('status'), from: issueStatusSchema, to: issueStatusSchema }),
  z.strictObject({
    field: z.literal('priority'),
    from: issuePrioritySchema,
    to: issuePrioritySchema,
  }),
  z.strictObject({
    field: z.literal('storyPoints'),
    from: storyPointsSchema.nullable(),
    to: storyPointsSchema.nullable(),
  }),
  z.strictObject({
    field: z.literal('assignee'),
    from: issueHistoryAssigneeSchema,
    to: issueHistoryAssigneeSchema,
  }),
  z.strictObject({
    field: z.literal('epic'),
    from: issueEpicSchema.nullable(),
    to: issueEpicSchema.nullable(),
  }),
  z.strictObject({
    field: z.literal('labels'),
    added: z.array(labelSchema),
    removed: z.array(labelSchema),
  }),
  z.strictObject({ field: z.literal('description') }),
  z.strictObject({ field: z.literal('acceptanceCriteria') }),
]);
export type IssueHistoryChange = z.infer<typeof issueHistoryChangeSchema>;

/** The sprint as it was when the issue entered or left it. */
export const issueHistorySprintSchema = z.strictObject({ id: z.uuid(), name: z.string() });
export type IssueHistorySprint = z.infer<typeof issueHistorySprintSchema>;

const entryBase = {
  id: z.uuid(),
  createdAt: z.string(),
  actor: issueHistoryActorSchema.nullable(),
};

export const issueHistoryEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...entryBase, kind: z.literal('created') }),
  z.strictObject({ ...entryBase, kind: z.literal('updated'), change: issueHistoryChangeSchema }),
  z.strictObject({ ...entryBase, kind: z.literal('blocked'), blocker: issueBlockerSchema }),
  z.strictObject({ ...entryBase, kind: z.literal('unblocked') }),
  z.strictObject({
    ...entryBase,
    kind: z.literal('sprintAdded'),
    sprint: issueHistorySprintSchema,
  }),
  z.strictObject({
    ...entryBase,
    kind: z.literal('sprintRemoved'),
    sprint: issueHistorySprintSchema,
  }),
]);
export type IssueHistoryEntry = z.infer<typeof issueHistoryEntrySchema>;

/** Entries go from the oldest to the newest. */
export const issueHistoryResponseSchema = z.array(issueHistoryEntrySchema);
export type IssueHistoryResponse = z.infer<typeof issueHistoryResponseSchema>;
