import type { SprintPulseResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';

export const SPRINT_PULSE_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/pulse';

/** Answers `GET .../pulse`, the score of an active sprint. By default the sprint is healthy. */
export const sprintPulseIs = (pulse: Partial<SprintPulseResponse> = {}) =>
  http.get(SPRINT_PULSE_PATH, () =>
    HttpResponse.json({ score: 100, zone: 'steady', ...pulse } satisfies SprintPulseResponse),
  );

/** Answers `GET .../pulse` with an API error. */
export const sprintPulseFails = (status = 500) =>
  http.get(SPRINT_PULSE_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
