import type { PulseSnapshot as PulseSnapshotRow } from '../../../generated/prisma/client.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseSnapshot } from '../domain/pulse-snapshot.js';
import {
  ConfidenceReason,
  FlowReason,
  PaceReason,
  ParticipationReason,
  type PulseReason,
  PulseReasonKinds,
  ScopeReason,
  WipReason,
} from '../domain/pulse-reason.js';
import type { PulseShare } from '../domain/sprint-pulse.js';

export const pulseSnapshotMapper = {
  toDomain(row: PulseSnapshotRow): PulseSnapshot {
    return PulseSnapshot.restore({
      id: row.id,
      organizationId: row.organizationId,
      sprintId: row.sprintId,
      date: CalendarDate.parse(row.date.toISOString().slice(0, 10)),
      score: row.score,
      // Only this adapter writes the columns, so their shape is known.
      components: row.components as unknown as PulseShare[],
      reasons: (row.reasons as unknown as PulseReason[]).map(toReason),
      createdAt: row.createdAt,
    });
  },
};

/** The column holds only the fields, so the class of the reason is built again. */
export function toReason(reason: PulseReason): PulseReason {
  switch (reason.kind) {
    case PulseReasonKinds.Pace:
      return new PaceReason(reason.unit, reason.lag, reason.size);
    case PulseReasonKinds.Scope:
      return new ScopeReason(reason.unit, reason.added, reason.removed);
    case PulseReasonKinds.Flow:
      return new FlowReason(reason.quietDays, reason.issues);
    case PulseReasonKinds.Wip:
      return new WipReason(reason.people, reason.limit);
    case PulseReasonKinds.Confidence:
      return new ConfidenceReason(reason.average);
    case PulseReasonKinds.Participation:
      return new ParticipationReason(reason.authors, reason.participants, reason.days);
  }
}
