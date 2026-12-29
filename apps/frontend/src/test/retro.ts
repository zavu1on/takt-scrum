import type {
  CreateRetroCardRequest,
  RetroCard,
  RetroResponse,
  SprintReplayResponse,
  UpdateRetroCardRequest,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

const RETRO_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/retro';

let cardCounter = 0;

/** A card of «Что мешало» by Anna, who may neither edit nor delete it unless the test says so. */
export function makeRetroCard(overrides: Partial<RetroCard> = {}): RetroCard {
  cardCounter += 1;
  return {
    id: `0190d3b0-0000-7000-8000-${String(cardCounter).padStart(12, '0')}`,
    column: 'went_wrong',
    text: 'Долгие сборки',
    author: { userId: 'user-1', name: 'Анна', avatarUrl: null, formerMember: false },
    canEdit: false,
    canDelete: false,
    ...overrides,
  };
}

/** The retro of «Спринт 1» without cards. */
export function makeRetro(overrides: Partial<RetroResponse> = {}): RetroResponse {
  return { sprint: { number: 1, name: 'Спринт 1' }, cards: [], ...overrides };
}

/** Answers `GET .../sprints/:sprintNumber/retro` with the retro. */
export const retroIs = (retro: RetroResponse = makeRetro()) =>
  http.get(RETRO_PATH, () => HttpResponse.json(retro));

/** Answers `GET .../sprints/:sprintNumber/retro` with an API error and an optional error code. */
export const retroFails = (status = 500, code?: string) =>
  http.get(RETRO_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

const CARDS_PATH = `${RETRO_PATH}/cards`;
const CARD_PATH = `${CARDS_PATH}/:cardId`;

const apiError = (status: number, code?: string) =>
  HttpResponse.json(
    { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
    { status },
  );

/** Answers `POST .../retro/cards` with `201` and an own card, and reports the request. */
export const retroCardIsAdded = (onAdd?: (request: CreateRetroCardRequest) => void) =>
  http.post(CARDS_PATH, async ({ request }) => {
    const body = (await request.json()) as CreateRetroCardRequest;
    onAdd?.(body);
    return HttpResponse.json(makeRetroCard({ ...body, canEdit: true, canDelete: true }), {
      status: 201,
    });
  });

/** Answers `POST .../retro/cards` with an API error and an optional error code. */
export const retroCardAddFails = (status = 500, code?: string) =>
  http.post(CARDS_PATH, () => apiError(status, code));

/** Answers `PATCH .../retro/cards/:cardId` with the card and its new text, and reports the request. */
export const retroCardIsSaved = (card: RetroCard, onSave?: (text: string) => void) =>
  http.patch(CARD_PATH, async ({ request }) => {
    const { text } = (await request.json()) as UpdateRetroCardRequest;
    onSave?.(text);
    return HttpResponse.json({ ...card, text });
  });

/** Answers `PATCH .../retro/cards/:cardId` with an API error and an optional error code. */
export const retroCardSaveFails = (status = 500, code?: string) =>
  http.patch(CARD_PATH, () => apiError(status, code));

/** Answers `DELETE .../retro/cards/:cardId` with `204`, and reports the id of the card. */
export const retroCardIsDeleted = (onDelete?: (cardId: string) => void) =>
  http.delete(CARD_PATH, ({ params }) => {
    onDelete?.(String(params.cardId));
    return new HttpResponse(null, { status: 204 });
  });

/** Answers `DELETE .../retro/cards/:cardId` with an API error and an optional error code. */
export const retroCardDeleteFails = (status = 500, code?: string) =>
  http.delete(CARD_PATH, () => apiError(status, code));

const REPLAY_PATH = `${RETRO_PATH}/replay`;

/** The replay of «Спринт 1», completed on 15 January, with no facts. */
export function makeSprintReplay(
  overrides: Partial<SprintReplayResponse> = {},
): SprintReplayResponse {
  return {
    completedOn: '2027-01-15',
    cardiogram: null,
    confidenceTrend: [],
    stalled: { quietDays: 2, total: 0, issues: [] },
    blocked: { total: 0, issues: [] },
    ...overrides,
  };
}

/** Answers `GET .../retro/replay` with the replay. */
export const sprintReplayIs = (replay: SprintReplayResponse = makeSprintReplay()) =>
  http.get(REPLAY_PATH, () => HttpResponse.json(replay));

/** Answers `GET .../retro/replay` with an API error. */
export const sprintReplayFails = (status = 500) => http.get(REPLAY_PATH, () => apiError(status));
