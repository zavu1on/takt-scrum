import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { SprintRepository } from '../application/ports/sprint.repository.js';
import { CalendarDate } from '../domain/calendar-date.js';
import { SprintStatuses } from '../domain/sprint-statuses.js';
import type { Sprint } from '../domain/sprint.js';
import { sprintMapper } from './sprint.mapper.js';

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

  async listPlanned(projectId: string): Promise<Sprint[]> {
    const rows = await this.prisma.db.sprint.findMany({
      where: { projectId, status: SprintStatuses.Planned },
      orderBy: [{ startDate: 'asc' }, { number: 'asc' }],
    });
    return rows.map((row) => sprintMapper.toDomain(row));
  }
}
