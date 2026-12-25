import type { SprintPulseResponse } from '@takt/contracts';
import type { PulseCardiogram } from '../domain/pulse-cardiogram.js';
import { type PulseReason, PulseReasonKinds } from '../domain/pulse-reason.js';
import type { SprintPulse } from '../domain/sprint-pulse.js';

export function toPulseResponse(
  { pulse, cardiogram }: { pulse: SprintPulse; cardiogram: PulseCardiogram },
  projectKey: string,
): SprintPulseResponse {
  return {
    score: pulse.score,
    zone: pulse.zone,
    components: pulse.breakdown.map(({ kind, value, weight }) => ({ kind, value, weight })),
    reasons: pulse.reasons.map((reason) => toReasonResponse(reason, projectKey)),
    cardiogram: {
      today: cardiogram.today.toString(),
      days: cardiogram.days.map((day) => ({ ...day, date: day.date.toString() })),
    },
  };
}

function toReasonResponse(
  reason: PulseReason,
  projectKey: string,
): SprintPulseResponse['reasons'][number] {
  switch (reason.kind) {
    case PulseReasonKinds.Pace: {
      const { unit, lag, size } = reason;
      return { kind: 'pace', unit, lag, size };
    }
    case PulseReasonKinds.Scope: {
      const { unit, added, removed } = reason;
      return { kind: 'scope', unit, added, removed };
    }
    case PulseReasonKinds.Flow: {
      const issues = reason.issues.map(({ id, number, title, state }) => ({
        id,
        key: `${projectKey}-${number}`,
        title,
        state,
      }));
      return { kind: 'flow', quietDays: reason.quietDays, issues };
    }
    case PulseReasonKinds.Wip:
      return { kind: 'wip', people: reason.people, limit: reason.limit };
    case PulseReasonKinds.Confidence:
      return { kind: 'confidence', average: reason.average };
    case PulseReasonKinds.Participation: {
      const { authors, participants, days } = reason;
      return { kind: 'participation', authors, participants, days };
    }
  }
}
