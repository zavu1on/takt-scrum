import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { IssueDetailQuery, type IssueDetailView } from '../application/ports/issue-detail.query.js';
import type { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
import type { IssueRef } from '../domain/issue-ref.js';

@Injectable()
export class PrismaIssueDetailQuery extends IssueDetailQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(projectId: string, ref: IssueRef): Promise<IssueDetailView | null> {
    const row = await this.prisma.db.issue.findFirst({
      where: {
        projectId,
        deletedAt: null,
        ...ref.match<{ id: string } | { number: number }>({
          byId: (id) => ({ id }),
          byNumber: (number) => ({ number }),
        }),
      },
      include: {
        epic: { select: { id: true, number: true, title: true } },
        blockedBy: { select: { id: true, number: true, title: true } },
        labels: {
          select: { label: { select: { id: true, name: true, nameKey: true, color: true } } },
        },
      },
    });
    if (row === null) return null;
    const labels = row.labels
      .map(({ label }) => label)
      // Names are compared by character code of the lower case key, like the label list.
      .toSorted((a, b) => (a.nameKey < b.nameKey ? -1 : a.nameKey > b.nameKey ? 1 : 0))
      .map(({ id, name, color }) => ({ id, name, color }));
    return {
      id: row.id,
      number: row.number,
      // The Prisma enums and the domain enums hold the same literal values.
      type: row.type as IssueTypes,
      title: row.title,
      status: row.status as IssueStatuses,
      priority: row.priority as IssuePriorities,
      storyPoints: row.storyPoints,
      description: row.description,
      acceptanceCriteria: row.acceptanceCriteria as { text: string; done: boolean }[],
      reporterId: row.reporterId,
      assigneeId: row.assigneeId,
      sprintId: row.sprintId,
      epic: row.epic,
      blocker:
        row.blockedReason === null
          ? null
          : { reason: row.blockedReason, blockingIssue: row.blockedBy },
      labels,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
