import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type StatusChange,
  StatusChangesQuery,
} from '../application/ports/status-changes.query.js';
import { IssueFields } from '../domain/issue-change.js';
import type { IssueStatuses } from '../domain/issue-enums.js';
import { IssueEventTypes } from '../domain/issue-event.js';

@Injectable()
export class PrismaStatusChangesQuery extends StatusChangesQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byActor(
    projectId: string,
    actorUserId: string,
    from: Date,
    to: Date,
  ): Promise<StatusChange[]> {
    const rows = await this.prisma.db.activityEvent.findMany({
      where: {
        projectId,
        actorId: actorUserId,
        createdAt: { gte: from, lt: to },
        type: IssueEventTypes.IssueUpdated,
        payload: { path: ['field'], equals: IssueFields.Status },
        issue: { deletedAt: null },
      },
      include: { issue: { select: { id: true, number: true, title: true, status: true } } },
    });
    return rows.map((row) => {
      // The filter on `issue` keeps only events that have one.
      const issue = row.issue!;
      return {
        id: row.id,
        issueId: issue.id,
        number: issue.number,
        title: issue.title,
        // The database enum and the domain enum hold the same literal values.
        status: issue.status as IssueStatuses,
        occurredAt: row.createdAt,
      };
    });
  }
}
