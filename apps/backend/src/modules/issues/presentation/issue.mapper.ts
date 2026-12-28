import {
  type BacklogIssue,
  type BacklogResponse,
  type IssueSummary,
  type Label as LabelBody,
  backlogResponseSchema,
  issueDetailSchema,
  issueSummarySchema,
  labelSchema,
  updateIssueRequestSchema,
} from '@takt/contracts';
import type { z } from 'zod';
import type { IssueBlockerView } from '../application/ports/backlog.query.js';
import type { IssueCard } from '../application/use-cases/get-issue.use-case.js';
import {
  type BacklogSectionIssue,
  BacklogSectionKinds,
} from '../application/use-cases/backlog-section.js';
import type { Backlog } from '../application/use-cases/get-backlog.use-case.js';
import type { Issue } from '../domain/issue.js';
import type { Label } from '../domain/label.js';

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
    // A created issue is never blocked, and the aggregate does not know the key of a blocker.
    blocker: null,
  });
}

export function toBlocker(
  blocker: IssueBlockerView | null,
  projectKey: string,
): IssueSummary['blocker'] {
  if (blocker === null) return null;
  const { blockingIssue } = blocker;
  return {
    reason: blocker.reason,
    blockingIssue:
      blockingIssue === null
        ? null
        : {
            id: blockingIssue.id,
            key: `${projectKey}-${blockingIssue.number}`,
            title: blockingIssue.title,
          },
  };
}

function toBacklogIssue(view: BacklogSectionIssue, projectKey: string): BacklogIssue {
  return {
    id: view.id,
    key: `${projectKey}-${view.number}`,
    number: view.number,
    type: view.type,
    title: view.title,
    status: view.status,
    priority: view.priority,
    storyPoints: view.storyPoints as IssueSummary['storyPoints'],
    blocker: toBlocker(view.blocker, projectKey),
    assigneeId: view.assigneeId,
    epicId: view.epicId,
    labelIds: view.labelIds,
    ready: view.ready,
  };
}

/** Builds the backlog body; the project key makes the issue keys. */
export function toBacklogResponse(
  { sections, velocity, velocitySprints }: Backlog,
  projectKey: string,
): BacklogResponse {
  return backlogResponseSchema.parse({
    velocity,
    velocitySprints,
    sections: sections.map((section) => {
      const issues = section.issues.map((view) => toBacklogIssue(view, projectKey));
      return section.kind === BacklogSectionKinds.Sprint
        ? { kind: section.kind, sprint: section.sprint, issues }
        : { kind: section.kind, issues };
    }),
  });
}

// The rich text schema is recursive, and TypeScript fails with "excessively deep" when it checks a
// value or an option against the inferred card type. The type is erased here; the schema still
// validates at run time.
export const issueDetailBodySchema = issueDetailSchema as unknown as z.ZodType;
export const updateIssueBodySchema = updateIssueRequestSchema as unknown as z.ZodType;

/** Builds the body of the issue card; the project key makes the keys of the issue and its epic. */
export function toIssueDetail(card: IssueCard, projectKey: string): unknown {
  const { issue, reporter, assignee, sprint } = card;
  // Checking the card against the recursive rich text schema is too deep for TypeScript.
  const body = {
    id: issue.id,
    key: `${projectKey}-${issue.number}`,
    number: issue.number,
    type: issue.type,
    title: issue.title,
    status: issue.status,
    priority: issue.priority,
    storyPoints: issue.storyPoints,
    description: issue.description,
    acceptanceCriteria: issue.acceptanceCriteria,
    assignee,
    reporter,
    epic:
      issue.epic === null
        ? null
        : { id: issue.epic.id, key: `${projectKey}-${issue.epic.number}`, title: issue.epic.title },
    blocker: toBlocker(issue.blocker, projectKey),
    labels: issue.labels,
    sprint,
    createdAt: issue.createdAt.toISOString(),
    updatedAt: issue.updatedAt.toISOString(),
  };
  return issueDetailBodySchema.parse(body);
}

/** Builds the body of a label. */
export function toLabel(label: Label): LabelBody {
  return labelSchema.parse({ id: label.id, name: label.name.value, color: label.color });
}
