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
  assignee_id: string | null;
  epic_id: string | null;
  sprint_id: string | null;
  has_description: boolean;
  criteria_count: number;
  label_ids: string[];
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
             b.id AS blocking_id, b.number AS blocking_number, b.title AS blocking_title,
             i.assignee_id, i.parent_id AS epic_id, i.sprint_id,
             i.description IS NOT NULL AS has_description,
             jsonb_array_length(i.acceptance_criteria)::int AS criteria_count,
             ARRAY(SELECT il.label_id FROM issue_labels il WHERE il.issue_id = i.id
                   ORDER BY il.label_id) AS label_ids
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
      assigneeId: row.assignee_id,
      epicId: row.epic_id,
      sprintId: row.sprint_id,
      labelIds: row.label_ids,
      hasDescription: row.has_description,
      acceptanceCriteriaCount: row.criteria_count,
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
