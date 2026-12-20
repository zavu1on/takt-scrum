import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { IssueActivityLog } from '../application/ports/issue-activity-log.js';
import type { IssueEvent } from '../domain/issue-event.js';
import { issueEventMapper } from './issue-event.mapper.js';

@Injectable()
export class PrismaIssueActivityLog extends IssueActivityLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /**
   * The history is read by `(created_at, id)`. The wall clock can step back (for example on a
   * virtual machine), so a new event never gets a time earlier than the events the issue already
   * has. The issue row is locked by the caller, so no other writer adds events in between, and
   * ids from one process keep growing, so equal times still sort in the order of saving.
   */
  async append(events: readonly IssueEvent[]): Promise<void> {
    if (events.length === 0) return;
    const issueIds = [...new Set(events.map((event) => event.issueId))];
    const latest = await this.prisma.db.activityEvent.groupBy({
      by: ['issueId'],
      where: { issueId: { in: issueIds } },
      _max: { createdAt: true },
    });
    const latestByIssue = new Map(latest.map((row) => [row.issueId, row._max.createdAt]));
    const rows = events.map((event) => {
      const row = issueEventMapper.toRow(event);
      const floor = latestByIssue.get(event.issueId);
      if (floor && floor > event.occurredAt) row.createdAt = floor;
      return row;
    });
    // One insert keeps the order of the ids; `db` joins the active transaction.
    await this.prisma.db.activityEvent.createMany({ data: rows });
  }
}
