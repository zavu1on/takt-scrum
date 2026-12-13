import type { Issue as IssueRow } from '../../../generated/prisma/client.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import type { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
import { IssueTitle } from '../domain/issue-title.js';
import { Issue } from '../domain/issue.js';
import { StoryPoints } from '../domain/story-points.js';

/** Converts between database rows and the `Issue` aggregate. */
export const issueMapper = {
  toDomain(row: IssueRow): Issue {
    return Issue.restore({
      id: row.id,
      organizationId: row.organizationId,
      projectId: row.projectId,
      number: row.number,
      // The Prisma enums and the domain enums hold the same literal values.
      type: row.type as IssueTypes,
      title: IssueTitle.restore(row.title),
      status: row.status as IssueStatuses,
      priority: row.priority as IssuePriorities,
      storyPoints: row.storyPoints === null ? null : StoryPoints.restore(row.storyPoints),
      reporterId: row.reporterId,
      rank: BacklogRank.of(row.backlogRank),
    });
  },

  toColumns(issue: Issue) {
    return {
      id: issue.id,
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      number: issue.number,
      type: issue.type,
      title: issue.title.value,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints?.value ?? null,
      reporterId: issue.reporterId,
      backlogRank: issue.rank.toString(),
    };
  },
};
