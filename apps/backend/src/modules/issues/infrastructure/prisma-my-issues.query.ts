import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type MyIssueView, MyIssuesQuery } from '../application/ports/my-issues.query.js';
import { type IssuePriorities, IssueStatuses, type IssueTypes } from '../domain/issue-enums.js';

@Injectable()
export class PrismaMyIssuesQuery extends MyIssuesQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openAssignedTo(
    organizationId: string,
    projectIds: readonly string[],
    userId: string,
  ): Promise<MyIssueView[]> {
    const rows = await this.prisma.db.issue.findMany({
      where: {
        organizationId,
        projectId: { in: [...projectIds] },
        assigneeId: userId,
        deletedAt: null,
        status: { not: IssueStatuses.Done },
      },
      include: { blockedBy: { select: { id: true, number: true, title: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      number: row.number,
      // The database enums and the domain enums hold the same literal values.
      type: row.type as IssueTypes,
      title: row.title,
      status: row.status as IssueStatuses,
      priority: row.priority as IssuePriorities,
      storyPoints: row.storyPoints,
      blocker:
        row.blockedReason === null
          ? null
          : { reason: row.blockedReason, blockingIssue: row.blockedBy },
      sprintId: row.sprintId,
      updatedAt: row.updatedAt,
    }));
  }
}
