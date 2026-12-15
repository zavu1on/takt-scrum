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
  blocked_reason: string | null;
  blocking_id: string | null;
  blocking_number: number | null;
  blocking_title: string | null;
}

@Injectable()
export class PrismaBacklogQuery extends BacklogQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async backlogIssues(projectId: string): Promise<BacklogIssueView[]> {
    // Ranks are compared by character code, and the ORM cannot set the collation of a sort.
    const rows = await this.prisma.db.$queryRaw<BacklogRow[]>`
      SELECT i.id, i.number, i.type::text AS type, i.title, i.status::text AS status,
             i.priority::text AS priority, i.story_points, i.blocked_reason,
             b.id AS blocking_id, b.number AS blocking_number, b.title AS blocking_title
      FROM issues i
      LEFT JOIN issues b ON b.id = i.blocked_by_issue_id
      WHERE i.project_id = ${projectId}::uuid AND i.deleted_at IS NULL
      ORDER BY i.backlog_rank COLLATE "C", i.number`;
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      // The database enums and the domain enums hold the same literal values.
      type: row.type as IssueTypes,
      title: row.title,
      status: row.status as IssueStatuses,
      priority: row.priority as IssuePriorities,
      storyPoints: row.story_points,
      blocker:
        row.blocked_reason === null
          ? null
          : {
              reason: row.blocked_reason,
              blockingIssue:
                row.blocking_id === null
                  ? null
                  : {
                      id: row.blocking_id,
                      number: row.blocking_number!,
                      title: row.blocking_title!,
                    },
            },
    }));
  }
}
