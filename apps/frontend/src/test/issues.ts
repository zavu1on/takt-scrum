import type {
  BacklogResponse,
  CreateIssueRequest,
  IssueSummary,
  MoveIssueRequest,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

let counter = 0;

/** An issue as the backlog returns it. Task `TKT-n` without an estimate by default. */
export function makeIssue(overrides: Partial<IssueSummary> = {}): IssueSummary {
  counter += 1;
  return {
    id: `5b1c2d52-6a0e-4a3b-9d61-${String(counter).padStart(12, '0')}`,
    key: `TKT-${counter}`,
    number: counter,
    type: 'task',
    title: `Задача ${counter}`,
    status: 'backlog',
    priority: 'medium',
    storyPoints: null,
    ...overrides,
  };
}

/** Answers `GET .../projects/:key/backlog` with one backlog section holding the given issues. */
export const backlogIs = (issues: IssueSummary[]) =>
  http.get('*/api/organizations/:orgId/projects/:key/backlog', () => {
    const body: BacklogResponse = { sections: [{ kind: 'backlog', issues }] };
    return HttpResponse.json(body);
  });

/** Answers `GET .../projects/:key/backlog` with an API error. */
export const backlogFails = (status = 500) =>
  http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/**
 * Answers `POST .../projects/:key/issues` with the created issue and reports the request.
 * @param existing How many issues the project already has: the new number follows it.
 */
export const issueIsCreated = (onCreate?: (request: CreateIssueRequest) => void, existing = 0) => {
  let number = existing;
  return http.post(
    '*/api/organizations/:orgId/projects/:key/issues',
    async ({ request, params }) => {
      const body = (await request.json()) as CreateIssueRequest;
      onCreate?.(body);
      number += 1;
      const issue: IssueSummary = {
        id: `5b1c2d52-6a0e-4a3b-9d61-${String(900 + number).padStart(12, '0')}`,
        key: `${String(params.key)}-${number}`,
        number,
        type: body.type,
        title: body.title,
        status: 'backlog',
        priority: 'medium',
        storyPoints: body.storyPoints ?? null,
      };
      return HttpResponse.json(issue, { status: 201 });
    },
  );
};

/** Answers `POST .../projects/:key/issues` with an API error. */
export const issueCreationFails = (status = 500, code?: string) =>
  http.post('*/api/organizations/:orgId/projects/:key/issues', () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/**
 * Answers `PUT .../issues/:issueId/backlog-position` with `204` and reports the moved issue id
 * and the request.
 */
export const issueIsMoved = (onMove?: (issueId: string, request: MoveIssueRequest) => void) =>
  http.put(
    '*/api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position',
    async ({ request, params }) => {
      onMove?.(String(params.issueId), (await request.json()) as MoveIssueRequest);
      return new HttpResponse(null, { status: 204 });
    },
  );

/** Answers `PUT .../issues/:issueId/backlog-position` with an API error. */
export const issueMoveFails = (status = 500, code?: string) =>
  http.put('*/api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position', () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );
