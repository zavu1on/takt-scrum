import type { CommentAuthor, IssueHistoryEntry } from '@takt/contracts';
import { http, HttpResponse } from 'msw';

let counter = 0;

const ANNA: CommentAuthor = {
  userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11',
  name: 'Анна',
  avatarUrl: null,
  formerMember: false,
};

/** An entry of the history as `GET .../history` returns it. Written by Анна by default. */
export function makeHistoryEntry(
  entry: Partial<IssueHistoryEntry> & Pick<IssueHistoryEntry, 'kind'> = { kind: 'created' },
): IssueHistoryEntry {
  counter += 1;
  return {
    id: `7a8b9c0d-1e2f-4a3b-8c4d-${String(counter).padStart(12, '0')}`,
    createdAt: '2026-01-15T10:30:00.000Z',
    actor: ANNA,
    ...entry,
  } as IssueHistoryEntry;
}

const HISTORY_PATH = '*/api/organizations/:orgId/projects/:key/issues/:issueRef/history';

/** Answers `GET .../history` with the given list. */
export const historyIs = (list: IssueHistoryEntry[]) =>
  http.get(HISTORY_PATH, () => HttpResponse.json(list));

/** Answers `GET .../history` with an API error. */
export const historyFails = (status = 500) =>
  http.get(HISTORY_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
