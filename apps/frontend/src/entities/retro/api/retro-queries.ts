import { retroResponseSchema, sprintReplayResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const retroKeys = {
  all: (orgId: string) => ['retro', orgId] as const,
  board: (orgId: string, projectKey: string, sprintNumber: string) =>
    [...retroKeys.all(orgId), 'board', projectKey, sprintNumber] as const,
  replay: (orgId: string, projectKey: string, sprintNumber: string) =>
    [...retroKeys.all(orgId), 'replay', projectKey, sprintNumber] as const,
};

const retroPath = (orgId: string, projectKey: string, sprintNumber: string) =>
  `/organizations/${orgId}/projects/${encodeURIComponent(projectKey)}/sprints/${encodeURIComponent(sprintNumber)}/retro`;

/** The address of the cards of a retro, or of one card when `cardId` is given. */
export function retroCardsPath(
  orgId: string,
  projectKey: string,
  sprintNumber: string,
  cardId?: string,
) {
  const base = `${retroPath(orgId, projectKey, sprintNumber)}/cards`;
  return cardId ? `${base}/${cardId}` : base;
}

/**
 * Loads the retro of a completed sprint. It is never fresh: without live updates this is the only
 * way to see the cards of other members.
 */
export const retroQuery = (orgId: string, projectKey: string, sprintNumber: string) =>
  queryOptions({
    queryKey: retroKeys.board(orgId, projectKey, sprintNumber),
    queryFn: () =>
      apiFetch(retroPath(orgId, projectKey, sprintNumber), { schema: retroResponseSchema }),
    staleTime: 0,
  });

/**
 * Loads the facts of a completed sprint. It is never fresh: the server counts them on each read, and
 * the settings of the organization change them.
 */
export const sprintReplayQuery = (orgId: string, projectKey: string, sprintNumber: string) =>
  queryOptions({
    queryKey: retroKeys.replay(orgId, projectKey, sprintNumber),
    queryFn: () =>
      apiFetch(`${retroPath(orgId, projectKey, sprintNumber)}/replay`, {
        schema: sprintReplayResponseSchema,
      }),
    staleTime: 0,
  });
