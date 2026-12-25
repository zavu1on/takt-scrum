import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseSnapshots } from '../application/ports/pulse-snapshots.js';
import type { PulseSnapshot } from '../domain/pulse-snapshot.js';
import { pulseSnapshotMapper } from './pulse-snapshot.mapper.js';

@Injectable()
export class PrismaPulseSnapshots extends PulseSnapshots {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(snapshot: PulseSnapshot): Promise<void> {
    const { id, organizationId, sprintId, score, createdAt } = snapshot;
    const date = snapshot.date.toString();
    const components = JSON.stringify(snapshot.components);
    const reasons = JSON.stringify(snapshot.reasons);
    // Prisma has no insert that skips one named conflict.
    await this.prisma.db.$executeRaw`
      INSERT INTO pulse_snapshots
        (id, organization_id, sprint_id, date, score, components, reasons, created_at)
      VALUES
        (${id}::uuid, ${organizationId}::uuid, ${sprintId}::uuid, ${date}::date, ${score},
         ${components}::jsonb, ${reasons}::jsonb, ${createdAt})
      ON CONFLICT (sprint_id, date) DO NOTHING
    `;
  }

  async sprintsWithSnapshot(sprintIds: readonly string[], date: CalendarDate): Promise<string[]> {
    const rows = await this.prisma.db.pulseSnapshot.findMany({
      where: { sprintId: { in: [...sprintIds] }, date: new Date(date.toString()) },
      select: { sprintId: true },
    });
    return rows.map((row) => row.sprintId);
  }

  async listBySprint(sprintId: string): Promise<PulseSnapshot[]> {
    const rows = await this.prisma.db.pulseSnapshot.findMany({
      where: { sprintId },
      orderBy: { date: 'asc' },
    });
    return rows.map((row) => pulseSnapshotMapper.toDomain(row));
  }
}
