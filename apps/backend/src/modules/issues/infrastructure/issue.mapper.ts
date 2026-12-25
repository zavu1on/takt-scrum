import { Prisma, type Issue as IssueRow } from '../../../generated/prisma/client.js';
import { AcceptanceCriteria, type AcceptanceCriterion } from '../domain/acceptance-criteria.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import type { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
import { BlockReason } from '../domain/block-reason.js';
import { IssueBlocker } from '../domain/issue-blocker.js';
import { IssueDescription } from '../domain/issue-description.js';
import { IssueLabels } from '../domain/issue-labels.js';
import { IssueTitle } from '../domain/issue-title.js';
import { Issue } from '../domain/issue.js';
import { StoryPoints } from '../domain/story-points.js';

/** A row of `issues` with the ids of its labels. */
export type IssueRowWithLabels = IssueRow & { labels: { labelId: string }[] };

/** Columns of `issues` that the aggregate owns, as the repository writes them. */
export type IssueColumns = ReturnType<typeof issueMapper.toColumns>;

/** Converts between database rows and the `Issue` aggregate. */
export const issueMapper = {
  toDomain(row: IssueRowWithLabels): Issue {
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
      sprintId: row.sprintId,
      description: row.description === null ? null : IssueDescription.restore(row.description),
      acceptanceCriteria: AcceptanceCriteria.restore(
        row.acceptanceCriteria as unknown as AcceptanceCriterion[],
      ),
      assigneeId: row.assigneeId,
      epicId: row.parentId,
      labelIds: IssueLabels.restore(row.labels.map((label) => label.labelId).toSorted()),
      blocker:
        row.blockedReason === null
          ? null
          : IssueBlocker.of(BlockReason.restore(row.blockedReason), row.blockedByIssueId),
      deletedAt: row.deletedAt,
      completedAt: row.completedAt,
      statusChangedAt: row.statusChangedAt,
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
      description:
        issue.description === null
          ? Prisma.DbNull
          : (issue.description.doc as Prisma.InputJsonValue),
      acceptanceCriteria: issue.acceptanceCriteria.items.map(({ text, done }) => ({ text, done })),
      assigneeId: issue.assigneeId,
      parentId: issue.epicId,
      isBlocked: issue.blocker !== null,
      blockedReason: issue.blocker?.reason.value ?? null,
      blockedByIssueId: issue.blocker?.blockingIssueId ?? null,
      deletedAt: issue.deletedAt,
      completedAt: issue.completedAt,
      statusChangedAt: issue.statusChangedAt,
    };
  },
};
