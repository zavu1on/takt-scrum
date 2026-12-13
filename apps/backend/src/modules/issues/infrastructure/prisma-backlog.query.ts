import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type BacklogIssueView, BacklogQuery } from '../application/ports/backlog.query.js';
import type { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';

interface BacklogRow {
  id: string;
  number: number;
  type: string;
  title: string;
  status: string;
  priority: string;
  story_points: number | null;
}

@Injectable()
export class PrismaBacklogQuery extends BacklogQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async backlogIssues(projectId: string): Promise<BacklogIssueView[]> {
    // Ranks are compared by character code, and the ORM cannot set the collation of a sort.
    const rows = await this.prisma.db.$queryRaw<BacklogRow[]>`
      SELECT id, number, type::text AS type, title, status::text AS status,
             priority::text AS priority, story_points
      FROM issues
      WHERE project_id = ${projectId}::uuid
      ORDER BY backlog_rank COLLATE "C", number`;
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      // The database enums and the domain enums hold the same literal values.
      type: row.type as IssueTypes,
      title: row.title,
      status: row.status as IssueStatuses,
      priority: row.priority as IssuePriorities,
      storyPoints: row.story_points,
    }));
  }
}
