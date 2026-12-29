import type {
  ActiveSprint,
  BurndownDay,
  CompleteSprintRequest,
  CreateSprintRequest,
  Sprint,
  SprintBurndownResponse,
  SprintDefaultsResponse,
  SprintHistoryItem,
  SprintOverviewResponse,
  SprintReport,
  SprintScopeChange,
  StartSprintRequest,
  VelocityReportResponse,
  VelocityReportSprint,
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

const COMPLETE_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/complete';

/** Answers `POST .../sprints/:sprintId/complete` with `200` and the completed sprint, and reports the request. */
export const sprintIsCompleted = (
  sprint: Sprint,
  onComplete?: (request: CompleteSprintRequest, sprintId: string) => void,
) =>
  http.post(COMPLETE_PATH, async ({ request, params }) => {
    onComplete?.((await request.json()) as CompleteSprintRequest, String(params.sprintId));
    return HttpResponse.json({ ...sprint, status: 'completed' } satisfies Sprint);
  });

/** Answers `POST .../sprints/:sprintId/complete` with an API error and an optional error code. */
export const sprintCompletionFails = (status = 500, code?: string) =>
  http.post(COMPLETE_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

const OVERVIEW_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber';

/** The overview of an active sprint without issues. Override the parts the test is about. */
export function makeSprintOverview(
  overrides: Partial<SprintOverviewResponse> = {},
): SprintOverviewResponse {
  return {
    sprint: {
      id: '6d2e3f63-7b1b-4b4c-8e72-000000000701',
      number: 1,
      name: 'Спринт 1',
      status: 'active',
      goal: 'Запустить онбординг',
      committedPoints: 0,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    },
    completedPoints: null,
    progress: { issues: 0, doneIssues: 0, points: 0, donePoints: 0, unestimatedIssues: 0 },
    velocity: null,
    velocitySprints: 0,
    finalPulse: null,
    scopeChanges: [],
    report: null,
    ...overrides,
  };
}

/** An issue of the report: committed with 5 SP and done, unless the test says otherwise. */
export function makeReportIssue(
  key: string,
  overrides: Partial<SprintReport['issues'][number]> = {},
): SprintReport['issues'][number] {
  return {
    key,
    title: `Задача ${key}`,
    deleted: false,
    committed: true,
    outcome: 'done',
    firstPoints: 5,
    lastPoints: 5,
    ...overrides,
  };
}

/** The report of the example «обычный спринт» of the spec. */
export function makeSprintReport(overrides: Partial<SprintReport> = {}): SprintReport {
  return {
    points: {
      committed: 10,
      added: 3,
      estimateChange: 2,
      completed: 5,
      carriedOver: 8,
      removed: 2,
    },
    issues: [
      makeReportIssue('TKT-1'),
      makeReportIssue('TKT-2', { outcome: 'carried_over', firstPoints: 3, lastPoints: 5 }),
      makeReportIssue('TKT-3', { outcome: 'removed', firstPoints: 2, lastPoints: 2 }),
      makeReportIssue('TKT-4', {
        committed: false,
        outcome: 'carried_over',
        firstPoints: 3,
        lastPoints: 3,
      }),
    ],
    ...overrides,
  };
}

let changeCounter = 0;

/** A scope log entry: an added issue `TKT-1` by Anna unless the test says otherwise. */
export function makeScopeChange(overrides: Partial<SprintScopeChange> = {}): SprintScopeChange {
  changeCounter += 1;
  return {
    id: `0190d3a0-0000-7000-8000-${String(changeCounter).padStart(12, '0')}`,
    kind: 'added',
    issue: { key: 'TKT-1', title: 'Первая', deleted: false },
    pointsBefore: null,
    pointsAfter: 3,
    actor: { userId: 'user-1', name: 'Анна', avatarUrl: null },
    occurredAt: '2027-01-05T10:00:00.000Z',
    ...overrides,
  };
}

/** Answers `GET .../sprints/:sprintNumber` with the given overview. */
export const sprintOverviewIs = (overview: SprintOverviewResponse) =>
  http.get(OVERVIEW_PATH, () => HttpResponse.json(overview));

// Only a number: `sprints/started` and other addresses under `sprints` must stay unhandled.
const NUMBERED_SPRINT_URL = /\/api\/organizations\/[^/]+\/projects\/[^/]+\/sprints\/\d+$/;

/** Answers `GET .../sprints/<number>` with a completed «Спринт 1». */
export const completedSprintByNumberIs = () => {
  const overview = makeSprintOverview();
  return http.get(NUMBERED_SPRINT_URL, () =>
    HttpResponse.json({
      ...overview,
      sprint: { ...overview.sprint, status: 'completed' },
      completedPoints: 0,
      progress: null,
    } satisfies SprintOverviewResponse),
  );
};

/** Answers `GET .../sprints/:sprintNumber` with an API error and an optional error code. */
export const sprintOverviewFails = (status = 500, code?: string) =>
  http.get(OVERVIEW_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** A completed sprint of the history: «Спринт 1» with 8 SP committed and 5 SP completed. */
export function makeSprintHistoryItem(
  sprint: Partial<Sprint> = {},
  completedPoints: number | null = 5,
  finalPulse: SprintHistoryItem['finalPulse'] = null,
): SprintHistoryItem {
  const number = sprint.number ?? 1;
  return {
    sprint: {
      id: `6d2e3f63-7b1b-4b4c-8e72-${String(700 + number).padStart(12, '0')}`,
      number,
      name: `Спринт ${number}`,
      status: 'completed',
      goal: 'Запустить онбординг',
      committedPoints: 8,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
      ...sprint,
    },
    completedPoints,
    finalPulse,
  };
}

/** Answers `GET .../sprints` with the history, from the last completed sprint to the first. */
export const sprintHistoryIs = (sprints: SprintHistoryItem[]) =>
  http.get(SPRINTS_PATH, () => HttpResponse.json({ sprints }));

/** Answers `GET .../sprints` with an API error. */
export const sprintHistoryFails = (status = 500) =>
  http.get(SPRINTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** A card of `GET .../active-sprints`: «Спринт 1» of 4–17 January 2027 of the project `TKT`. */
export function makeActiveSprint(
  project: Partial<ActiveSprint['project']> = {},
  overrides: Partial<Omit<ActiveSprint, 'project'>> = {},
): ActiveSprint {
  const { sprint, progress } = makeSprintOverview();
  return {
    project: { key: 'TKT', name: 'Takt', ...project },
    sprint,
    progress: progress!,
    pulse: { score: 100, zone: 'steady' },
    ...overrides,
  };
}

const ACTIVE_SPRINTS_PATH = '*/api/organizations/:orgId/active-sprints';

/** Answers `GET /api/organizations/:orgId/active-sprints` with the sprints, in the given order. */
export const activeSprintsAre = (sprints: ActiveSprint[]) =>
  http.get(ACTIVE_SPRINTS_PATH, () => HttpResponse.json({ sprints }));

/** Answers `GET /api/organizations/:orgId/active-sprints` with an API error. */
export const activeSprintsFail = (status = 500) =>
  http.get(ACTIVE_SPRINTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

const STARTED_PATH = '*/api/organizations/:orgId/projects/:key/sprints/started';

/** Answers `GET .../sprints/started` with the sprints, the active one first. */
export const startedSprintsAre = (sprints: Sprint[]) =>
  http.get(STARTED_PATH, () => HttpResponse.json({ sprints }));

/**
 * Keeps `GET .../sprints/started` pending until `release()`. The handler that follows this one in
 * `server.use` answers then. `asked` tells that a request has been sent.
 */
export function holdStartedSprints() {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = {
    asked: false,
    release,
    handler: http.get(STARTED_PATH, async () => {
      held.asked = true;
      await gate;
    }),
  };
  return held;
}

/** Answers `GET .../sprints/started` with an API error. */
export const startedSprintsFail = (status = 500) =>
  http.get(STARTED_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

const WEEK_IDEAL = [18, 16, 14, 12, 10, 10, 10, 8, 6, 4, 2, 0, 0, 0];
const WEEK_REMAINING = [20, 15, 15, 18, 23, 21, 21, 21];

/** The days of «Спринт 1», 4–17 January 2027, in the example «неделя работы» of the spec. */
export function makeBurndownDays(
  remaining: (number | null)[] = WEEK_REMAINING,
): SprintBurndownResponse['days'] {
  return WEEK_IDEAL.map((ideal, index): BurndownDay => ({
    date: `2027-01-${String(4 + index).padStart(2, '0')}`,
    working: index % 7 < 5,
    ideal,
    remaining: remaining[index] ?? null,
  })) as SprintBurndownResponse['days'];
}

/** The burndown of «неделя работы» on 11 January: `TKT-4` was added on 7 January. */
export function makeBurndown(
  overrides: Partial<SprintBurndownResponse> = {},
): SprintBurndownResponse {
  return {
    sprint: { ...makeSprintOverview().sprint, committedPoints: 20 },
    unit: 'points',
    committed: 20,
    unestimatedIssues: 0,
    start: { date: '2027-01-04', remaining: 20 },
    today: '2027-01-11',
    days: makeBurndownDays(),
    scopeChanges: [{ ...makeScopeChange(), date: '2027-01-07' }],
    ...overrides,
  };
}

export const BURNDOWN_PATH =
  '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/burndown';

/** Answers `GET .../sprints/:sprintNumber/burndown` with the burndown of the asked sprint. */
export const burndownIs = (...burndowns: SprintBurndownResponse[]) =>
  http.get(BURNDOWN_PATH, ({ params }) => {
    const found = burndowns.find(
      (burndown) => String(burndown.sprint.number) === params.sprintNumber,
    );
    return found ? HttpResponse.json(found) : new HttpResponse(null, { status: 404 });
  });

/** Answers `GET .../sprints/:sprintNumber/burndown` of any sprint with «неделя работы». */
export const anyBurndownIs = () =>
  http.get(BURNDOWN_PATH, ({ params }) => {
    const burndown = makeBurndown();
    return HttpResponse.json({
      ...burndown,
      sprint: { ...burndown.sprint, number: Number(params.sprintNumber) },
    } satisfies SprintBurndownResponse);
  });

/** Answers `GET .../sprints/:sprintNumber/burndown` with an API error and an optional error code. */
export const burndownFails = (status = 500, code?: string) =>
  http.get(BURNDOWN_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** A sprint of the velocity report: «Спринт N» of the given number. */
export function makeVelocitySprint(
  number: number,
  committedPoints: number,
  completedPoints: number,
  name = `Спринт ${number}`,
): VelocityReportSprint {
  return { number, name, committedPoints, completedPoints };
}

/** The report of the example «четыре спринта». */
export function makeVelocityReport(
  overrides: Partial<VelocityReportResponse> = {},
): VelocityReportResponse {
  return {
    sprints: [
      makeVelocitySprint(1, 20, 10),
      makeVelocitySprint(2, 20, 20),
      makeVelocitySprint(3, 22, 21),
      makeVelocitySprint(4, 18, 22),
    ],
    average: 18.25,
    ...overrides,
  };
}

const VELOCITY_PATH = '*/api/organizations/:orgId/projects/:key/sprints/velocity';

/** Answers `GET .../sprints/velocity` with the report. */
export const velocityReportIs = (report: VelocityReportResponse = makeVelocityReport()) =>
  http.get(VELOCITY_PATH, () => HttpResponse.json(report));

/** Answers `GET .../sprints/velocity` with an API error. */
export const velocityReportFails = (status = 500) =>
  http.get(VELOCITY_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
