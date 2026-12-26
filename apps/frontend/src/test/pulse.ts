import type { SprintPulseResponse } from '@takt/contracts';
import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect } from 'vitest';
import { sprintPulseQuery } from '@/entities/pulse';
import { server } from './server';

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

/**
 * Keeps the Pulse of a sprint mounted, as the open board does, and counts its requests. It returns
 * after the first read.
 */
export async function watchSprintPulse(queryClient: QueryClient, organizationId = 'org-1') {
  const pulse = { reads: 0 };
  server.use(
    http.get(SPRINT_PULSE_PATH, () => {
      pulse.reads += 1;
      return HttpResponse.json(makeSprintPulse());
    }),
  );
  new QueryObserver(queryClient, sprintPulseQuery(organizationId, 'TKT', 'sprint-1')).subscribe(
    () => undefined,
  );
  await waitFor(() => expect(pulse.reads).toBe(1));
  return pulse;
}
