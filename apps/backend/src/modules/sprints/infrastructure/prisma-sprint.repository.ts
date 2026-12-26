import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  type SprintNumberAndName,
  SprintRepository,
} from '../application/ports/sprint.repository.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { SprintCommitment } from '../domain/sprint-commitment.js';
import type { SprintCompletion } from '../domain/sprint-completion.js';
import { SprintScopeOutcomes } from '../domain/sprint-scope-item.js';
import { ActiveSprintExistsError } from '../domain/sprints.errors.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';
import type { Sprint } from '../domain/sprint.js';
import { sprintMapper } from './sprint.mapper.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Order of completed sprints, the latest first. The history and the velocity share it, so the
 * velocity counts the top rows of the history.
 */
const COMPLETED_NEWEST_FIRST: Prisma.SprintOrderByWithRelationInput[] = [
  { completedAt: { sort: 'desc', nulls: 'last' } },
  { number: 'desc' },
];

@Injectable()
export class PrismaSprintRepository extends SprintRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(sprint: Sprint): Promise<void> {
    await this.prisma.db.sprint.create({ data: sprintMapper.toColumns(sprint) });
  }

  async latestEndDate(projectId: string): Promise<CalendarDate | null> {
    const result = await this.prisma.db.sprint.aggregate({
      where: { projectId },
      _max: { endDate: true },
    });
    const latest = result._max.endDate;
    return latest === null ? null : CalendarDate.parse(latest.toISOString().slice(0, 10));
  }

  async listOpen(projectId: string): Promise<Sprint[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { projectId, status: { in: [SprintStatuses.Active, SprintStatuses.Planned] } },
      orderBy: [{ startDate: 'asc' }, { number: 'asc' }],
    });
    const open = rows.map((row) => sprintMapper.toDomain(row));
    // The project has at most one active sprint, and it goes first.
    return [
      ...open.filter((sprint) => sprint.status === SprintStatuses.Active),
      ...open.filter((sprint) => sprint.status !== SprintStatuses.Active),
    ];
  }

  async listActive(projectIds: readonly string[]): Promise<Sprint[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { projectId: { in: [...projectIds] }, status: SprintStatuses.Active },
    });
    return rows.map((row) => sprintMapper.toDomain(row));
  }

  async listAllActive(): Promise<Sprint[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { status: SprintStatuses.Active },
    });
    return rows.map((row) => sprintMapper.toDomain(row));
  }

  findRefs(organizationId: string, ids: readonly string[]): Promise<SprintNumberAndName[]> {
    return this.prisma.db.sprint.findMany({
      where: { organizationId, id: { in: [...ids] } },
      select: { id: true, number: true, name: true },
    });
  }

  async listCompleted(projectId: string): Promise<Sprint[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { projectId, status: SprintStatuses.Completed },
      orderBy: COMPLETED_NEWEST_FIRST,
    });
    return rows.map((row) => sprintMapper.toDomain(row));
  }

  async findByNumber(projectId: string, number: number): Promise<Sprint | null> {
    const row = await this.prisma.db.sprint.findUnique({
      where: { projectId_number: { projectId, number } },
    });
    return row === null ? null : sprintMapper.toDomain(row);
  }

  async findInProjectForUpdate(projectId: string, sprintId: string): Promise<Sprint | null> {
    if (!UUID_PATTERN.test(sprintId)) {
      return null;
    }
    // `NO KEY UPDATE` lets a new scope log entry refer to the sprint: its `KEY SHARE` lock does not
    // wait. With `FOR UPDATE` an estimate change and a completion would deadlock.
    const locked = await this.prisma.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM sprints
      WHERE project_id = ${projectId}::uuid AND id = ${sprintId}::uuid FOR NO KEY UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    return this.findInProject(projectId, sprintId);
  }

  async hasActive(projectId: string): Promise<boolean> {
    const count = await this.prisma.db.sprint.count({
      where: { projectId, status: SprintStatuses.Active },
    });
    return count > 0;
  }

  async saveStart(sprint: Sprint, commitment: SprintCommitment): Promise<void> {
    try {
      await this.prisma.db.sprint.update({
        where: { id: sprint.id },
        data: sprintMapper.toStartColumns(sprint),
      });
    } catch (error) {
      // Only the index of one active sprint per project can reject this update.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ActiveSprintExistsError('The project already has an active sprint');
      }
      throw error;
    }
    await this.prisma.db.sprintIssue.createMany({
      data: commitment.entries.map((entry) => ({
        sprintId: sprint.id,
        issueId: entry.issueId,
        organizationId: sprint.organizationId,
        addedAt: entry.addedAt,
        committed: entry.committed,
        pointsAtAdd: entry.pointsAtAdd,
      })),
    });
  }

  async saveCompletion(sprint: Sprint, completion: SprintCompletion): Promise<void> {
    await this.prisma.db.sprint.update({
      where: { id: sprint.id },
      data: sprintMapper.toCompletionColumns(sprint),
    });
    const setOutcome = (issueIds: readonly string[], outcome: SprintScopeOutcomes) =>
      this.prisma.db.sprintIssue.updateMany({
        where: { sprintId: sprint.id, issueId: { in: [...issueIds] }, removedAt: null },
        data: { outcome },
      });
    await setOutcome(completion.doneIssueIds, SprintScopeOutcomes.Done);
    await setOutcome(completion.openIssueIds, SprintScopeOutcomes.CarriedOver);
  }

  async findInProject(projectId: string, sprintId: string): Promise<Sprint | null> {
    // The id column is a UUID, so PostgreSQL would reject any other text.
    if (!UUID_PATTERN.test(sprintId)) {
      return null;
    }
    const row = await this.prisma.db.sprint.findFirst({ where: { id: sprintId, projectId } });
    return row === null ? null : sprintMapper.toDomain(row);
  }

  async recentCompletedPoints(projectId: string, limit: number): Promise<(number | null)[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { projectId, status: SprintStatuses.Completed },
      orderBy: COMPLETED_NEWEST_FIRST,
      take: limit,
      select: { completedPoints: true },
    });
    return rows.map((row) => row.completedPoints);
  }
}
