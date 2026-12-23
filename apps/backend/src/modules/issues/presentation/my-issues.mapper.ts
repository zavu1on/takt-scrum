import { type MyIssuesResponse, myIssuesResponseSchema } from '@takt/contracts';
import type { MyIssue } from '../application/use-cases/list-my-issues.use-case.js';
import { toBlocker } from './issue.mapper.js';

/** Builds the body of "My issues"; the key of each project makes the issue keys. */
export function toMyIssuesResponse(issues: MyIssue[]): MyIssuesResponse {
  return myIssuesResponseSchema.parse({
    issues: issues.map((issue) => ({
      id: issue.id,
      key: `${issue.projectKey}-${issue.number}`,
      number: issue.number,
      type: issue.type,
      title: issue.title,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      blocker: toBlocker(issue.blocker, issue.projectKey),
      projectKey: issue.projectKey,
      activeSprint: issue.activeSprint,
    })),
  });
}
