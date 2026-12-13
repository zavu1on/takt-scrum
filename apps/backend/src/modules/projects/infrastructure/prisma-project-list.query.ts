import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type ProjectListItem, ProjectListQuery } from '../application/ports/project-list.query.js';

interface ProjectListRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  default_sprint_days: number;
  created_at: Date;
  archived_at: Date | null;
  favorited_at: Date | null;
  last_opened_at: Date | null;
}

@Injectable()
export class PrismaProjectListQuery extends ProjectListQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listForMember(organizationId: string, membershipId: string): Promise<ProjectListItem[]> {
    // The ORM cannot sort by a nullable column of a joined table with NULLS LAST.
    const rows = await this.prisma.db.$queryRaw<ProjectListRow[]>`
      SELECT p.id, p.key, p.name, p.description, p.default_sprint_days, p.created_at,
             p.archived_at, s.favorited_at, s.last_opened_at
      FROM projects p
      LEFT JOIN project_user_states s
        ON s.project_id = p.id AND s.membership_id = ${membershipId}::uuid
      WHERE p.organization_id = ${organizationId}::uuid
      ORDER BY s.last_opened_at DESC NULLS LAST, p.created_at DESC, p.id DESC`;
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      sprintLength: row.default_sprint_days,
      createdAt: row.created_at,
      archivedAt: row.archived_at,
      isFavorite: row.favorited_at !== null,
      lastOpenedAt: row.last_opened_at,
    }));
  }
}
