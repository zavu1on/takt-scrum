import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  IssueRepository,
  type ClearedBlockingLink,
  type EpicSummary,
  type IssueNumberAndTitle,
  type ReleasedAssignment,
} from '../application/ports/issue.repository.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import type { EpicRef, Issue } from '../domain/issue.js';
import type { IssueRef } from '../domain/issue-ref.js';
import { IssueStatuses, type IssueTypes } from '../domain/issue-enums.js';
import { type IssueColumns, issueMapper } from './issue.mapper.js';

const WITH_LABELS = { labels: { select: { labelId: true } } } as const;

@Injectable()
export class PrismaIssueRepository extends IssueRepository {
  /** Columns and labels of each issue as they were read, to find what `save` has to write. */
  private readonly loaded = new WeakMap<Issue, { columns: IssueColumns; labelIds: string[] }>();

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(issue: Issue): Promise<void> {
    await this.prisma.db.issue.create({ data: issueMapper.toColumns(issue) });
    await this.replaceLabels(issue, false);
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

  async firstBacklogRank(projectId: string): Promise<BacklogRank | null> {
    const rows = await this.prisma.db.$queryRaw<{ backlog_rank: string }[]>`
      SELECT backlog_rank FROM issues
      WHERE project_id = ${projectId}::uuid
      ORDER BY backlog_rank COLLATE "C"
      LIMIT 1`;
    return rows.length === 0 ? null : BacklogRank.of(rows[0]!.backlog_rank);
  }

  async lockBacklog(projectId: string): Promise<void> {
    await this.prisma.db.$queryRaw`
      SELECT 1 FROM issue_counters WHERE project_id = ${projectId}::uuid FOR UPDATE`;
  }

  async findInProject(projectId: string, issueId: string): Promise<Issue | null> {
    const row = await this.prisma.db.issue.findFirst({
      where: { id: issueId, projectId, deletedAt: null },
      include: WITH_LABELS,
    });
    return row === null ? null : this.read(row);
  }

  async listSprintIssues(
    projectId: string,
    sprintId: string,
  ): Promise<{ issueId: string; storyPoints: number | null; done: boolean }[]> {
    // The status is read under the row lock, so it is the status at the end of the transaction.
    const rows = await this.prisma.db.$queryRaw<
      { id: string; story_points: number | null; status: string }[]
    >`
      SELECT id, story_points, status::text AS status FROM issues
      WHERE project_id = ${projectId}::uuid AND sprint_id = ${sprintId}::uuid AND deleted_at IS NULL
      ORDER BY backlog_rank COLLATE "C"
      FOR UPDATE`;
    return rows.map((row) => ({
      issueId: row.id,
      storyPoints: row.story_points,
      done: row.status === IssueStatuses.Done,
    }));
  }

  async findByRefForUpdate(projectId: string, ref: IssueRef): Promise<Issue | null> {
    const locked = await ref.match({
      byId: (id) =>
        this.prisma.db.$queryRaw<{ id: string }[]>`
          SELECT id FROM issues
          WHERE project_id = ${projectId}::uuid AND id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`,
      byNumber: (number) =>
        this.prisma.db.$queryRaw<{ id: string }[]>`
          SELECT id FROM issues
          WHERE project_id = ${projectId}::uuid AND number = ${number} AND deleted_at IS NULL
          FOR UPDATE`,
    });
    if (locked.length === 0) return null;
    return this.findInProject(projectId, locked[0]!.id);
  }

  async findEpicForShare(projectId: string, epicId: string): Promise<EpicRef | null> {
    const rows = await this.prisma.db.$queryRaw<{ id: string; type: string }[]>`
      SELECT id, type::text AS type FROM issues
      WHERE project_id = ${projectId}::uuid AND id = ${epicId}::uuid AND deleted_at IS NULL
      FOR SHARE`;
    // The database enum and the domain enum hold the same literal values.
    return rows.length === 0 ? null : { id: rows[0]!.id, type: rows[0]!.type as IssueTypes };
  }

  async findAssigneeForShare(
    projectId: string,
    issueId: string,
  ): Promise<{ assigneeId: string | null } | null> {
    const rows = await this.prisma.db.$queryRaw<{ assignee_id: string | null }[]>`
      SELECT assignee_id FROM issues
      WHERE project_id = ${projectId}::uuid AND id = ${issueId}::uuid AND deleted_at IS NULL
      FOR SHARE`;
    return rows.length === 0 ? null : { assigneeId: rows[0]!.assignee_id };
  }

  async findBlockingIssueForShare(projectId: string, issueId: string): Promise<EpicSummary | null> {
    const rows = await this.prisma.db.$queryRaw<EpicSummary[]>`
      SELECT id, number, title FROM issues
      WHERE project_id = ${projectId}::uuid AND id = ${issueId}::uuid AND deleted_at IS NULL
      FOR SHARE`;
    return rows[0] ?? null;
  }

  async findEpicSummaries(projectId: string, ids: readonly string[]): Promise<EpicSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.db.issue.findMany({
      where: { projectId, id: { in: [...ids] } },
      select: { id: true, number: true, title: true },
    });
    return rows;
  }

  async findRefs(organizationId: string, ids: readonly string[]): Promise<IssueNumberAndTitle[]> {
    return this.prisma.db.issue.findMany({
      where: { organizationId, id: { in: [...ids] }, deletedAt: null },
      select: { id: true, number: true, title: true },
    });
  }

  async findIdByRef(projectId: string, ref: IssueRef): Promise<string | null> {
    const row = await this.prisma.db.issue.findFirst({
      where: {
        projectId,
        deletedAt: null,
        ...ref.match<{ id: string } | { number: number }>({
          byId: (id) => ({ id }),
          byNumber: (number) => ({ number }),
        }),
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  async hasChildren(issueId: string): Promise<boolean> {
    return (
      (await this.prisma.db.issue.count({ where: { parentId: issueId, deletedAt: null } })) > 0
    );
  }

  async save(issue: Issue): Promise<void> {
    const columns = issueMapper.toColumns(issue);
    const before = this.loaded.get(issue);
    const changed = Object.fromEntries(
      Object.entries(columns).filter(
        ([name, value]) =>
          before === undefined ||
          JSON.stringify(value) !== JSON.stringify(before.columns[name as keyof IssueColumns]),
      ),
    );
    const labelIds = issue.labelIds.ids;
    const labelsChanged =
      before === undefined || [...labelIds].toSorted().join() !== before.labelIds.join();
    if (Object.keys(changed).length === 0 && !labelsChanged) return;
    if (Object.keys(changed).length > 0) {
      await this.prisma.db.issue.update({ where: { id: issue.id }, data: changed });
    }
    if (labelsChanged) await this.replaceLabels(issue, true);
    this.loaded.set(issue, { columns, labelIds: [...labelIds].toSorted() });
  }

  async detachChildren(epicId: string): Promise<string[]> {
    const rows = await this.prisma.db.$queryRaw<{ id: string }[]>`
      UPDATE issues SET parent_id = NULL, updated_at = now()
      FROM (
        SELECT id FROM issues
        WHERE parent_id = ${epicId}::uuid AND deleted_at IS NULL
        ORDER BY id
        FOR UPDATE
      ) AS child
      WHERE issues.id = child.id
      RETURNING issues.id`;
    return rows.map((row) => row.id).toSorted();
  }

  async clearBlockingLinks(issueId: string): Promise<ClearedBlockingLink[]> {
    const rows = await this.prisma.db.$queryRaw<{ id: string; blocked_reason: string }[]>`
      UPDATE issues SET blocked_by_issue_id = NULL, updated_at = now()
      FROM (
        SELECT id FROM issues
        WHERE blocked_by_issue_id = ${issueId}::uuid AND deleted_at IS NULL
        ORDER BY id
        FOR UPDATE
      ) AS blocked
      WHERE issues.id = blocked.id
      RETURNING issues.id, issues.blocked_reason`;
    return rows
      .map((row) => ({ issueId: row.id, reason: row.blocked_reason }))
      .toSorted((a, b) => (a.issueId < b.issueId ? -1 : 1));
  }

  async releaseAssignees(
    organizationId: string,
    projectId: string | null,
    userIds: readonly string[],
  ): Promise<ReleasedAssignment[]> {
    if (userIds.length === 0) return [];
    // The subquery locks the rows and keeps the old assignee, which RETURNING cannot read otherwise.
    const rows = await this.prisma.db.$queryRaw<
      { id: string; project_id: string; sprint_id: string | null; assignee_id: string }[]
    >`
      UPDATE issues SET assignee_id = NULL, updated_at = now()
      FROM (
        SELECT id, assignee_id FROM issues
        WHERE organization_id = ${organizationId}::uuid
          AND (${projectId}::uuid IS NULL OR project_id = ${projectId}::uuid)
          AND deleted_at IS NULL
          AND assignee_id = ANY(${[...userIds]}::uuid[])
        ORDER BY id
        FOR UPDATE
      ) AS old
      WHERE issues.id = old.id
      RETURNING issues.id, issues.project_id, issues.sprint_id, old.assignee_id`;
    return rows
      .map((row) => ({
        issueId: row.id,
        projectId: row.project_id,
        sprintId: row.sprint_id,
        assigneeId: row.assignee_id,
      }))
      .toSorted((a, b) => (a.issueId < b.issueId ? -1 : a.issueId > b.issueId ? 1 : 0));
  }

  private async replaceLabels(issue: Issue, clear: boolean): Promise<void> {
    if (clear) await this.prisma.db.issueLabel.deleteMany({ where: { issueId: issue.id } });
    if (issue.labelIds.ids.length === 0) return;
    await this.prisma.db.issueLabel.createMany({
      data: issue.labelIds.ids.map((labelId) => ({
        issueId: issue.id,
        labelId,
        organizationId: issue.organizationId,
      })),
    });
  }

  private read(row: Parameters<typeof issueMapper.toDomain>[0]): Issue {
    const issue = issueMapper.toDomain(row);
    this.loaded.set(issue, {
      columns: issueMapper.toColumns(issue),
      labelIds: [...issue.labelIds.ids].toSorted(),
    });
    return issue;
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

  async updatePlacement(issue: Issue): Promise<void> {
    // `updated_at` changes with the placement, because the issue changed.
    await this.prisma.db.issue.update({
      where: { id: issue.id },
      data: { backlogRank: issue.rank.toString(), sprintId: issue.sprintId },
    });
  }
}
