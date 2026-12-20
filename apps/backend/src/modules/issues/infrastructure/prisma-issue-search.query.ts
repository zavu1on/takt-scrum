import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type IssueSearchHit, IssueSearchQuery } from '../application/ports/issue-search.query.js';
import type { IssueTypes } from '../domain/issue-enums.js';

interface IssueSearchRow {
  id: string;
  number: number;
  type: string;
  title: string;
  project_key: string;
  project_name: string;
}

/** Makes `%`, `_` and `\` match themselves in an `ILIKE ... ESCAPE '\'` pattern. */
const escapeLikePattern = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

@Injectable()
export class PrismaIssueSearchQuery extends IssueSearchQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async search(organizationId: string, text: string, limit: number): Promise<IssueSearchHit[]> {
    const pattern = `%${escapeLikePattern(text)}%`;
    const rows = await this.prisma.db.$queryRaw<IssueSearchRow[]>`
      SELECT i.id, i.number, i.type::text AS type, i.title,
             p.key AS project_key, p.name AS project_name
      FROM issues i
      JOIN projects p ON p.id = i.project_id
      WHERE i.organization_id = ${organizationId}::uuid
        AND i.deleted_at IS NULL
        AND (i.title ILIKE ${pattern} ESCAPE '\\'
             OR (p.key || '-' || i.number) ILIKE ${pattern} ESCAPE '\\')
      ORDER BY upper(p.key || '-' || i.number) = upper(${text}) DESC, i.updated_at DESC, i.id
      LIMIT ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      // The database enum and the domain enum hold the same literal values.
      type: row.type as IssueTypes,
      title: row.title,
      projectKey: row.project_key,
      projectName: row.project_name,
    }));
  }
}
