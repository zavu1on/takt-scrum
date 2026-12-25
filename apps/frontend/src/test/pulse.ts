import type { SprintPulseResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';

export const SPRINT_PULSE_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/pulse';

/**
 * The response of a healthy sprint in which nobody has checked in yet. The cardiogram holds one day,
 * today, with the score and the zone of the response.
 */
export const makeSprintPulse = (pulse: Partial<SprintPulseResponse> = {}): SprintPulseResponse => {
  const { score = 100, zone = 'steady' } = pulse;
  return {
    score,
    zone,
    components: [
      { kind: 'pace', value: 1, weight: 0.35 / 0.85 },
      { kind: 'scope', value: 1, weight: 0.2 / 0.85 },
      { kind: 'flow', value: 1, weight: 0.2 / 0.85 },
      { kind: 'wip', value: 1, weight: 0.1 / 0.85 },
      { kind: 'confidence', value: null, weight: null },
    ],
    reasons: [],
    cardiogram: { today: '2027-01-11', days: [{ date: '2027-01-11', score, zone }] },
    ...pulse,
  };
};

/** Answers `GET .../pulse`, the score of an active sprint. By default the sprint is healthy. */
export const sprintPulseIs = (pulse: Partial<SprintPulseResponse> = {}) =>
  http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(makeSprintPulse(pulse)));

/** Answers `GET .../pulse` with an API error. */
export const sprintPulseFails = (status = 500) =>
  http.get(SPRINT_PULSE_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
