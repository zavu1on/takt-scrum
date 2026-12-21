import type {
  CreateSprintRequest,
  Sprint,
  SprintDefaultsResponse,
  StartSprintRequest,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

const DEFAULTS_PATH = '*/api/organizations/:orgId/projects/:key/sprints/defaults';
const SPRINTS_PATH = '*/api/organizations/:orgId/projects/:key/sprints';

/** Answers `GET .../sprints/defaults` with the given number and dates. */
export const sprintDefaultsAre = (defaults: SprintDefaultsResponse) =>
  http.get(DEFAULTS_PATH, () => HttpResponse.json(defaults));

/** Answers `GET .../sprints/defaults` with an API error. */
export const sprintDefaultsFail = (status = 500) =>
  http.get(DEFAULTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** Answers `POST .../sprints` with `201` and the planned sprint, and reports the request. */
export const sprintIsCreated = (onCreate?: (request: CreateSprintRequest) => void, number = 2) =>
  http.post(SPRINTS_PATH, async ({ request }) => {
    const body = (await request.json()) as CreateSprintRequest;
    onCreate?.(body);
    const sprint: Sprint = {
      id: `6d2e3f63-7b1b-4b4c-8e72-${String(800 + number).padStart(12, '0')}`,
      number,
      status: 'planned',
      goal: null,
      committedPoints: null,
      ...body,
    };
    return HttpResponse.json(sprint, { status: 201 });
  });

/** Answers `POST .../sprints` with an API error. */
export const sprintCreationFails = (status = 500) =>
  http.post(SPRINTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

const START_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/start';

/** Answers `POST .../sprints/:sprintId/start` with `200` and the active sprint, and reports the request. */
export const sprintIsStarted = (
  onStart?: (request: StartSprintRequest, sprintId: string) => void,
  number = 1,
) =>
  http.post(START_PATH, async ({ request, params }) => {
    const body = (await request.json()) as StartSprintRequest;
    onStart?.(body, String(params.sprintId));
    const sprint: Sprint = {
      id: String(params.sprintId),
      number,
      name: `Спринт ${number}`,
      status: 'active',
      committedPoints: 0,
      ...body,
    };
    return HttpResponse.json(sprint);
  });

/** Answers `POST .../sprints/:sprintId/start` with an API error and an optional error code. */
export const sprintStartFails = (status = 500, code?: string) =>
  http.post(START_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );
