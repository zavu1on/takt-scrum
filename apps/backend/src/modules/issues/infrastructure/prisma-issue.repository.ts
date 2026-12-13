import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { IssueRepository } from '../application/ports/issue.repository.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import type { Issue } from '../domain/issue.js';
import { issueMapper } from './issue.mapper.js';

@Injectable()
export class PrismaIssueRepository extends IssueRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(issue: Issue): Promise<void> {
    await this.prisma.db.issue.create({ data: issueMapper.toColumns(issue) });
  }

  async lastBacklogRank(projectId: string): Promise<BacklogRank | null> {
    // Ranks are compared by character code, not by the collation of the database.
    const rows = await this.prisma.db.$queryRaw<{ backlog_rank: string }[]>`
      SELECT backlog_rank FROM issues
      WHERE project_id = ${projectId}::uuid
      ORDER BY backlog_rank COLLATE "C" DESC
      LIMIT 1`;
    return rows.length === 0 ? null : BacklogRank.of(rows[0]!.backlog_rank);
  }
}
