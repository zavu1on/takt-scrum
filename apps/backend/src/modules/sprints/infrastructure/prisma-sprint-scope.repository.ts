import { Injectable } from '@nestjs/common';
import type { SprintIssue as SprintIssueRow } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { SprintScopeRepository } from '../application/ports/sprint-scope.repository.js';
import type { SprintScopeChange } from '../domain/sprint-scope-change.js';
import { sprintScopeChangeMapper } from './sprint-scope-change.mapper.js';
import { SprintScopeItem, type SprintScopeOutcomes } from '../domain/sprint-scope-item.js';

// The Prisma enum and the domain enum hold the same literal values.
function toItem(row: SprintIssueRow): SprintScopeItem {
  return SprintScopeItem.restore({
    sprintId: row.sprintId,
    issueId: row.issueId,
    organizationId: row.organizationId,
    addedAt: row.addedAt,
    removedAt: row.removedAt,
    committed: row.committed,
    pointsAtAdd: row.pointsAtAdd,
    outcome: row.outcome as SprintScopeOutcomes | null,
  });
}

@Injectable()
export class PrismaSprintScopeRepository extends SprintScopeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(sprintId: string, issueId: string): Promise<SprintScopeItem | null> {
    const row = await this.prisma.db.sprintIssue.findUnique({
      where: { sprintId_issueId: { sprintId, issueId } },
    });
    return row === null ? null : toItem(row);
  }

  async listItems(sprintId: string): Promise<SprintScopeItem[]> {
    const rows = await this.prisma.db.sprintIssue.findMany({ where: { sprintId } });
    return rows.map(toItem);
  }

  async save(item: SprintScopeItem): Promise<void> {
    await this.prisma.db.sprintIssue.upsert({
      where: { sprintId_issueId: { sprintId: item.sprintId, issueId: item.issueId } },
      create: {
        sprintId: item.sprintId,
        issueId: item.issueId,
        organizationId: item.organizationId,
        addedAt: item.addedAt,
        removedAt: item.removedAt,
        committed: item.committed,
        pointsAtAdd: item.pointsAtAdd,
        outcome: item.outcome,
      },
      // The first addition, its estimate and the commitment flag never change.
      update: { removedAt: item.removedAt, outcome: item.outcome },
    });
  }

  async listChanges(sprintId: string): Promise<SprintScopeChange[]> {
    const rows = await this.prisma.db.sprintScopeChange.findMany({
      where: { sprintId },
      // Ids are UUID v7, so entries of the same moment also go from the newest to the oldest.
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => sprintScopeChangeMapper.toDomain(row));
  }

  countCommitted(sprintId: string): Promise<number> {
    return this.prisma.db.sprintIssue.count({ where: { sprintId, committed: true } });
  }

  async append(change: SprintScopeChange): Promise<void> {
    await this.prisma.db.sprintScopeChange.create({
      data: {
        id: change.id,
        organizationId: change.organizationId,
        sprintId: change.sprintId,
        issueId: change.issueId,
        actorId: change.actorId,
        kind: change.kind,
        pointsBefore: change.pointsBefore,
        pointsAfter: change.pointsAfter,
        occurredAt: change.occurredAt,
      },
    });
  }
}
