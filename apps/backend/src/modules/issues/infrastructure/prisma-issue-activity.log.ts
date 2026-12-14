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

  async append(events: readonly IssueEvent[]): Promise<void> {
    if (events.length === 0) return;
    // One insert keeps the order of the ids; `db` joins the active transaction.
    await this.prisma.db.activityEvent.createMany({ data: events.map(issueEventMapper.toRow) });
  }
}
