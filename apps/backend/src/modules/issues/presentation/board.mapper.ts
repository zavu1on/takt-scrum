import { type BoardResponse, boardResponseSchema } from '@takt/contracts';
import type { Board } from '../application/use-cases/get-board.use-case.js';
import { toBlocker } from './issue.mapper.js';

/** Builds the board body; the project key makes the issue keys. */
export function toBoardResponse({ sprint, issues }: Board, projectKey: string): BoardResponse {
  return boardResponseSchema.parse({
    sprint,
    issues: issues.map((issue) => ({
      id: issue.id,
      key: `${projectKey}-${issue.number}`,
      number: issue.number,
      type: issue.type,
      title: issue.title,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      blocker: toBlocker(issue.blocker, projectKey),
      assignee: issue.assignee,
      epicId: issue.epicId,
      labels: issue.labels,
      aging: issue.aging,
    })),
  });
}
