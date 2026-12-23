import { z } from 'zod';
import { issueSummarySchema } from './issues.js';

/** An open issue of the current user with its project and, if it is in one, its active sprint. */
export const myIssueSchema = issueSummarySchema.extend({
  projectKey: z.string(),
  activeSprint: z.object({ number: z.int().positive(), name: z.string() }).nullable(),
});
export type MyIssue = z.infer<typeof myIssueSchema>;

export const myIssuesResponseSchema = z.object({ issues: z.array(myIssueSchema) });
export type MyIssuesResponse = z.infer<typeof myIssuesResponseSchema>;
