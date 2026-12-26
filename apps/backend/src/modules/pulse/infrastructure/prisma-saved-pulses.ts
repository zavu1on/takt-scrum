import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  type PulseCalculationToSave,
  type ReplacedPulse,
  SavedPulses,
} from '../application/ports/saved-pulses.js';
import type { PulseReason } from '../domain/pulse-reason.js';
import { SavedPulse } from '../domain/saved-pulse.js';
import type { PulseShare } from '../domain/sprint-pulse.js';
import { toReason } from './pulse-snapshot.mapper.js';

/** A row with either a whole calculation or none of it; a CHECK keeps that. */
type SprintPulseRow = { sprintId: string; changedNo: bigint } & (
  | {
      day: Date;
      score: number;
      components: PulseShare[];
      reasons: PulseReason[];
      measuredNo: bigint;
      ageMinutes: number;
    }
  | { measuredNo: null }
);

@Injectable()
export class PrismaSavedPulses extends SavedPulses {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(sprintIds: readonly string[]): Promise<Map<string, SavedPulse>> {
    if (sprintIds.length === 0) return new Map();
    // The age is counted by the database, so it does not depend on the clock of the application.
    const rows = await this.prisma.db.$queryRaw<SprintPulseRow[]>`
      SELECT sprint_id AS "sprintId", changed_no AS "changedNo", day, score, components, reasons,
             measured_no AS "measuredNo",
             (EXTRACT(EPOCH FROM now() - measured_at) / 60)::float8 AS "ageMinutes"
      FROM sprint_pulses
      WHERE sprint_id = ANY(${[...sprintIds]}::uuid[])
    `;
    return new Map(rows.map((row) => [row.sprintId, toSavedPulse(row)]));
  }

  async nextNumber(): Promise<number> {
    const [row] = await this.prisma.db.$queryRaw<{ number: bigint }[]>`
      SELECT nextval('sprint_pulse_numbers') AS number
    `;
    return Number(row!.number);
  }

  async save(calculation: PulseCalculationToSave): Promise<ReplacedPulse | null> {
    const { organizationId, sprintId, score, measuredNo } = calculation;
    const day = calculation.day.toString();
    const components = JSON.stringify(calculation.breakdown);
    const reasons = JSON.stringify(calculation.reasons);
    // Two queries, because one command cannot return the score that it replaces: RETURNING gives
    // only new values. The lock makes other writers wait, so they see the score written here.
    const [previous] = await this.prisma.db.$queryRaw<{ score: number | null }[]>`
      SELECT score FROM sprint_pulses WHERE sprint_id = ${sprintId}::uuid FOR UPDATE
    `;
    // The number is checked in the write itself: without a row there is nothing to lock.
    const written = await this.prisma.db.$executeRaw`
      INSERT INTO sprint_pulses AS saved
        (sprint_id, organization_id, day, score, components, reasons, measured_no, measured_at)
      VALUES
        (${sprintId}::uuid, ${organizationId}::uuid, ${day}::date, ${score},
         ${components}::jsonb, ${reasons}::jsonb, ${measuredNo}, now())
      ON CONFLICT (sprint_id) DO UPDATE SET
        day = excluded.day,
        score = excluded.score,
        components = excluded.components,
        reasons = excluded.reasons,
        measured_no = excluded.measured_no,
        measured_at = excluded.measured_at
      WHERE saved.measured_no IS NULL OR saved.measured_no < excluded.measured_no
    `;
    return written === 0 ? null : { previousScore: previous?.score ?? null };
  }

  async markChanged(organizationId: string, sprintId: string): Promise<void> {
    await this.prisma.db.$executeRaw`
      INSERT INTO sprint_pulses AS saved (sprint_id, organization_id, changed_no)
      VALUES (${sprintId}::uuid, ${organizationId}::uuid, nextval('sprint_pulse_numbers'))
      ON CONFLICT (sprint_id) DO UPDATE SET
        changed_no = GREATEST(saved.changed_no, excluded.changed_no)
    `;
  }
}

function toSavedPulse(row: SprintPulseRow): SavedPulse {
  return new SavedPulse(
    row.sprintId,
    Number(row.changedNo),
    row.measuredNo === null
      ? null
      : {
          day: CalendarDate.parse(row.day.toISOString().slice(0, 10)),
          score: row.score,
          breakdown: row.components,
          reasons: row.reasons.map(toReason),
          measuredNo: Number(row.measuredNo),
          ageMinutes: row.ageMinutes,
        },
  );
}
