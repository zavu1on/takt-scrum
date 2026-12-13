import { BacklogRank } from '../domain/backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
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
  });
}
