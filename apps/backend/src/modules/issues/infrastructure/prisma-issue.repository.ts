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

  async lockBacklog(projectId: string): Promise<void> {
    await this.prisma.db.$queryRaw`
      SELECT 1 FROM issue_counters WHERE project_id = ${projectId}::uuid FOR UPDATE`;
  }

  async findInProject(projectId: string, issueId: string): Promise<Issue | null> {
    const row = await this.prisma.db.issue.findFirst({ where: { id: issueId, projectId } });
    return row === null ? null : issueMapper.toDomain(row);
  }

  async nextBacklogRank(
    projectId: string,
    after: BacklogRank | null,
    excludingIssueId: string,
  ): Promise<BacklogRank | null> {
    const rows =
      after === null
        ? await this.prisma.db.$queryRaw<{ backlog_rank: string }[]>`
            SELECT backlog_rank FROM issues
            WHERE project_id = ${projectId}::uuid AND id <> ${excludingIssueId}::uuid
            ORDER BY backlog_rank COLLATE "C"
            LIMIT 1`
        : await this.prisma.db.$queryRaw<{ backlog_rank: string }[]>`
            SELECT backlog_rank FROM issues
            WHERE project_id = ${projectId}::uuid AND id <> ${excludingIssueId}::uuid
              AND backlog_rank COLLATE "C" > ${after.toString()}
            ORDER BY backlog_rank COLLATE "C"
            LIMIT 1`;
    return rows.length === 0 ? null : BacklogRank.of(rows[0]!.backlog_rank);
  }

  async updateRank(issue: Issue): Promise<void> {
    // `updated_at` changes with the rank, because the issue changed.
    await this.prisma.db.issue.update({
      where: { id: issue.id },
      data: { backlogRank: issue.rank.toString() },
    });
  }
}
