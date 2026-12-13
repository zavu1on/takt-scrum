import {
  type BacklogResponse,
  type IssueSummary,
  backlogResponseSchema,
  issueSummarySchema,
} from '@takt/contracts';
import type { BacklogIssueView } from '../application/ports/backlog.query.js';
import type { BacklogSection } from '../application/use-cases/backlog-section.js';
import type { Issue } from '../domain/issue.js';

/** Builds the body of a created issue. */
export function toIssueSummary(issue: Issue, projectKey: string): IssueSummary {
  return issueSummarySchema.parse({
    id: issue.id,
    key: issue.key(projectKey),
    number: issue.number,
    type: issue.type,
    title: issue.title.value,
    status: issue.status,
    priority: issue.priority,
    storyPoints: issue.storyPoints?.value ?? null,
  });
}

function toBacklogIssue(view: BacklogIssueView, projectKey: string): IssueSummary {
  return {
    id: view.id,
    key: `${projectKey}-${view.number}`,
    number: view.number,
    type: view.type,
    title: view.title,
    status: view.status,
    priority: view.priority,
    storyPoints: view.storyPoints as IssueSummary['storyPoints'],
  };
}

/** Builds the backlog body; the project key makes the issue keys. */
export function toBacklogResponse(sections: BacklogSection[], projectKey: string): BacklogResponse {
  return backlogResponseSchema.parse({
    sections: sections.map((section) => ({
      kind: section.kind,
      issues: section.issues.map((view) => toBacklogIssue(view, projectKey)),
    })),
  });
}
