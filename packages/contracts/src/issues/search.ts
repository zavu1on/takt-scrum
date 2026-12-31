import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';
import { issueTypeSchema } from './issues.js';

/** Maximum number of results returned by the issue search. */
export const ISSUE_SEARCH_LIMIT = 20;
/** Maximum length of the search text. */
export const ISSUE_SEARCH_TEXT_MAX = 255;

export const issueSearchQuerySchema = z.object({
  q: storableTextSchema.trim().min(1).max(ISSUE_SEARCH_TEXT_MAX),
});
export type IssueSearchQuery = z.infer<typeof issueSearchQuerySchema>;

export const issueSearchResultSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  type: issueTypeSchema,
  title: z.string(),
  project: z.object({ key: z.string(), name: z.string() }),
});
export type IssueSearchResult = z.infer<typeof issueSearchResultSchema>;

export const issueSearchResponseSchema = z.array(issueSearchResultSchema).max(ISSUE_SEARCH_LIMIT);
export type IssueSearchResponse = z.infer<typeof issueSearchResponseSchema>;
