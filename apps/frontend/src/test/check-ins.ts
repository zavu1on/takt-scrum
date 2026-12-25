import type {
  CheckIn,
  CheckInDigestEntry,
  CheckInDigestResponse,
  CheckInDraftResponse,
  CreateCheckInRequest,
  MyCheckInResponse,
  TodayCheckInsResponse,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

export const MY_CHECK_IN_PATH =
  '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins/mine';

/** Today's check-in of «Спринт 1» with all three texts and confidence 4. */
export function makeCheckIn(overrides: Partial<CheckIn> = {}): CheckIn {
  return {
    id: '0190d3a0-0000-7000-8000-000000000901',
    sprintId: '6d2e3f63-7b1b-4b4c-8e72-000000000701',
    date: '2027-01-11',
    doneText: 'Сделал форму входа',
    planText: 'Описать API',
    blockersText: 'Жду доступ к серверу',
    confidence: 4,
    linkedIssues: [],
    ...overrides,
  };
}

/** Answers `GET .../check-ins/mine`. By default the user may send a check-in and has not yet. */
export const myCheckInIs = (response: Partial<MyCheckInResponse> = {}) =>
  http.get(MY_CHECK_IN_PATH, () =>
    HttpResponse.json({ canCheckIn: true, checkIn: null, ...response }),
  );

/** Answers `GET .../check-ins/mine` with an API error. */
export const myCheckInFails = (status = 500) =>
  http.get(MY_CHECK_IN_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

export const CHECK_IN_DRAFT_PATH =
  '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins/draft';

/** Answers `GET .../check-ins/draft` with the issues moved on the previous working day. */
export const checkInDraftIs = (issues: CheckInDraftResponse['issues']) =>
  http.get(CHECK_IN_DRAFT_PATH, () => HttpResponse.json({ issues }));

/** Answers `GET .../check-ins/draft` with an API error. */
export const checkInDraftFails = (status = 500) =>
  http.get(CHECK_IN_DRAFT_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

const SEND_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins';

/**
 * Answers `POST .../check-ins` with `201` and the stored answers, and reports the request. From then
 * on `GET .../check-ins/mine` returns them too, as the server does.
 */
export function checkInIsAccepted(onSend?: (request: CreateCheckInRequest) => void) {
  let sent: CheckIn | null = null;
  return [
    http.post(SEND_PATH, async ({ request }) => {
      const body = (await request.json()) as CreateCheckInRequest;
      onSend?.(body);
      sent = makeCheckIn(body);
      return HttpResponse.json(sent, { status: 201 });
    }),
    http.get(MY_CHECK_IN_PATH, () =>
      HttpResponse.json({ canCheckIn: !sent, checkIn: sent } satisfies MyCheckInResponse),
    ),
  ];
}

/** Answers `POST .../check-ins` with an API error and an optional error code. */
export const checkInSendFails = (status = 500, code?: string) =>
  http.post(SEND_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

const TODAY_PATH = '*/api/organizations/:orgId/check-ins/today';

/** Answers `GET .../check-ins/today` with the sprints where the user can or did check in. */
export const todayCheckInsAre = (sprints: TodayCheckInsResponse['sprints']) =>
  http.get(TODAY_PATH, () => HttpResponse.json({ sprints }));

/** Answers `GET .../check-ins/today` with an API error. */
export const todayCheckInsFail = (status = 500) =>
  http.get(TODAY_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

export const CHECK_IN_DIGEST_PATH = SEND_PATH;

/** The digest of Monday 11 January 2027 without check-ins, participants and trend. */
export function makeCheckInDigest(
  overrides: Partial<CheckInDigestResponse> = {},
): CheckInDigestResponse {
  return {
    date: '2027-01-11',
    isWorkingDay: true,
    checkIns: [],
    missing: [],
    averageConfidence: null,
    trend: [],
    ...overrides,
  };
}

/** A participant of the digest, with the name as the id. */
export const makeDigestUser = (name: string) => ({ userId: name, name, avatarUrl: null });

let digestEntries = 0;

/** Today's check-in of one participant in the digest. */
export const makeDigestEntry = (
  name: string,
  overrides: Partial<CheckIn> = {},
): CheckInDigestEntry => ({
  author: makeDigestUser(name),
  checkIn: makeCheckIn({
    id: `0190d3a0-0000-7000-8000-${String(++digestEntries).padStart(12, '0')}`,
    ...overrides,
  }),
});

/** Answers `GET .../check-ins`, the digest of the team. */
export const checkInDigestIs = (overrides: Partial<CheckInDigestResponse> = {}) =>
  http.get(CHECK_IN_DIGEST_PATH, () => HttpResponse.json(makeCheckInDigest(overrides)));

/** Answers `GET .../check-ins` with an API error. */
export const checkInDigestFails = (status = 500) =>
  http.get(CHECK_IN_DIGEST_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
