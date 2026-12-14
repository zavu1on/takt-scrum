import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { IssueHistoryQuery } from '../application/ports/issue-history.query.js';
import type { IssueEvent } from '../domain/issue-event.js';
import { issueEventMapper } from './issue-event.mapper.js';

@Injectable()
export class PrismaIssueHistoryQuery extends IssueHistoryQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByIssue(issueId: string): Promise<IssueEvent[]> {
    const rows = await this.prisma.db.activityEvent.findMany({
      where: { issueId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(issueEventMapper.toEvent);
  }
}
