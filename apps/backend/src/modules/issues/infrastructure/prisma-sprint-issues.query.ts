import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type SprintIssueRefView,
  type SprintProgressView,
  SprintIssuesQuery,
  type SprintWorkView,
} from '../application/ports/sprint-issues.query.js';
import { IssueStatuses } from '../domain/issue-enums.js';

@Injectable()
export class PrismaSprintIssuesQuery extends SprintIssuesQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]> {
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, sprintId, deletedAt: null },
      select: { storyPoints: true, status: true },
    });
    return rows.map((row) => ({
      storyPoints: row.storyPoints,
      done: row.status === IssueStatuses.Done,
    }));
  }

  async workIssues(projectId: string, sprintId: string): Promise<SprintWorkView[]> {
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, sprintId, deletedAt: null },
      select: {
        id: true,
        number: true,
        title: true,
        storyPoints: true,
        status: true,
        assigneeId: true,
        isBlocked: true,
        statusChangedAt: true,
      },
    });
    // The database enum and the domain enum hold the same literal values.
    return rows.map(({ isBlocked, status, ...row }) => ({
      ...row,
      status: status as IssueStatuses,
      blocked: isBlocked,
    }));
  }

  async issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]> {
    // Deleted issues are read on purpose: the scope log keeps naming them.
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, id: { in: [...issueIds] } },
      select: { id: true, number: true, title: true, deletedAt: true },
    });
    return rows.map(({ deletedAt, ...row }) => ({ ...row, deleted: deletedAt !== null }));
  }
}
