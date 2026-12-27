import { AcceptanceCriteria } from '../domain/acceptance-criteria.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
import { IssueDescription } from '../domain/issue-description.js';
import { BlockReason } from '../domain/block-reason.js';
import { IssueBlocker } from '../domain/issue-blocker.js';
import { IssueLabels } from '../domain/issue-labels.js';
import { IssueTitle } from '../domain/issue-title.js';
import { Issue } from '../domain/issue.js';
import { StoryPoints } from '../domain/story-points.js';

export interface AnIssueOptions {
  id?: string;
  organizationId?: string;
  projectId?: string;
  number?: number;
  type?: IssueTypes;
  title?: string;
  status?: IssueStatuses;
  priority?: IssuePriorities;
  storyPoints?: number | null;
  reporterId?: string;
  rank?: string;
  sprintId?: string | null;
  description?: unknown;
  acceptanceCriteria?: { text: string; done: boolean }[];
  assigneeId?: string | null;
  epicId?: string | null;
  labelIds?: string[];
  blocker?: { reason: string; blockingIssueId: string | null } | null;
  deletedAt?: Date | null;
  completedAt?: Date | null;
  statusChangedAt?: Date;
}

/** Builds a stored issue. Only the fields that matter to a test are set. */
export function anIssue(options: AnIssueOptions = {}): Issue {
  const number = options.number ?? 1;
  return Issue.restore({
    id: options.id ?? `issue-${number}`,
    organizationId: options.organizationId ?? 'org-1',
    projectId: options.projectId ?? 'project-1',
    number,
    type: options.type ?? IssueTypes.Task,
    title: IssueTitle.restore(options.title ?? 'Настроить CI'),
    status: options.status ?? IssueStatuses.Backlog,
    priority: options.priority ?? IssuePriorities.Medium,
    storyPoints: options.storyPoints == null ? null : StoryPoints.restore(options.storyPoints),
    reporterId: options.reporterId ?? 'user-1',
    rank: BacklogRank.of(options.rank ?? 'i00000'),
    sprintId: options.sprintId ?? null,
    description: options.description == null ? null : IssueDescription.restore(options.description),
    acceptanceCriteria: AcceptanceCriteria.restore(options.acceptanceCriteria ?? []),
    assigneeId: options.assigneeId ?? null,
    epicId: options.epicId ?? null,
    labelIds: IssueLabels.restore(options.labelIds ?? []),
    blocker: options.blocker
      ? IssueBlocker.of(
          BlockReason.restore(options.blocker.reason),
          options.blocker.blockingIssueId,
        )
      : null,
    deletedAt: options.deletedAt ?? null,
    completedAt: options.completedAt ?? null,
    statusChangedAt: options.statusChangedAt ?? new Date('2026-12-14T09:00:00Z'),
  });
}
