import {
  PROJECT_PERMISSIONS,
  type CreateExampleProjectRequest,
  type CreateProjectRequest,
  type ProjectAccess,
  type ProjectKeyAvailabilityResponse,
  type ProjectMemberResponse,
  type ProjectResponse,
  type ProjectSummary,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

let counter = 0;

/** A project as `GET /api/organizations/:orgId/projects` returns it. */
export function makeProject(overrides: Partial<ProjectSummary> = {}): ProjectSummary {
  counter += 1;
  return {
    id: `7a2d3b63-7b1f-4b4c-8e72-${String(counter).padStart(12, '0')}`,
    key: 'TKT',
    name: 'Takt',
    description: null,
    defaultSprintDays: 14,
    createdAt: '2026-01-01T10:00:00.000Z',
    archivedAt: null,
    isFavorite: false,
    lastOpenedAt: null,
    ...overrides,
  };
}

/** The access of a Lead: every action of the project. */
export const LEAD_ACCESS: ProjectAccess = {
  role: 'lead',
  scrumRole: null,
  permissions: [...PROJECT_PERMISSIONS],
};

/** A project as `GET /api/organizations/:orgId/projects/:key` returns it. Lead access by default. */
export function makeProjectResponse(overrides: Partial<ProjectResponse> = {}): ProjectResponse {
  return { ...makeProject(), myRole: 'lead', access: LEAD_ACCESS, ...overrides };
}

let memberCounter = 0;

/** A member of a project as `GET .../projects/:key/members` returns it. */
export function makeProjectMember(
  overrides: Partial<ProjectMemberResponse> = {},
): ProjectMemberResponse {
  memberCounter += 1;
  const suffix = String(memberCounter).padStart(12, '0');
  return {
    membershipId: `6c3e4d74-8c2a-4d5d-9f83-${suffix}`,
    userId: `9d2e3b63-7b1f-4b4c-8e72-${suffix}`,
    name: 'Участник',
    email: `project-member${memberCounter}@example.com`,
    avatarUrl: null,
    role: 'member',
    scrumRole: null,
    addedAt: '2026-01-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Answers `GET /api/organizations/:orgId/projects/:key/members` with the given list. */
export const projectMembersAre = (list: ProjectMemberResponse[]) =>
  http.get('*/api/organizations/:orgId/projects/:key/members', () => HttpResponse.json(list));

/** Answers `GET /api/organizations/:orgId/projects/:key/members` with an API error. */
export const projectMembersFail = (status = 500) =>
  http.get('*/api/organizations/:orgId/projects/:key/members', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** Answers `GET /api/organizations/:orgId/projects` with the given list. */
export const projectsAre = (list: ProjectSummary[]) =>
  http.get('*/api/organizations/:orgId/projects', () => HttpResponse.json(list));

/**
 * Answers `GET /api/organizations/:orgId/projects/key-availability`.
 * @param taken Taken keys with the suggestion for each of them.
 * @param onAsk Called with every asked key.
 */
export const projectKeysAre = (
  taken: Record<string, string | null> = {},
  onAsk?: (key: string) => void,
) =>
  http.get('*/api/organizations/:orgId/projects/key-availability', ({ request }) => {
    const key = new URL(request.url).searchParams.get('key') ?? '';
    onAsk?.(key);
    const body: ProjectKeyAvailabilityResponse =
      key in taken
        ? { key, available: false, suggestion: taken[key] ?? null }
        : { key, available: true, suggestion: null };
    return HttpResponse.json(body);
  });

/** Answers `POST /api/organizations/:orgId/projects` with the created project and reports the request. */
export const projectIsCreated = (onCreate?: (request: CreateProjectRequest) => void) =>
  http.post('*/api/organizations/:orgId/projects', async ({ request }) => {
    const body = (await request.json()) as CreateProjectRequest;
    onCreate?.(body);
    return HttpResponse.json(
      {
        ...makeProjectResponse({
          key: body.key,
          name: body.name,
          description: body.description ?? null,
          defaultSprintDays: body.defaultSprintDays ?? 14,
        }),
      },
      { status: 201 },
    );
  });

/** Answers `POST /api/organizations/:orgId/projects/example` with the key and reports the request. */
export const exampleProjectIsCreated = (
  key: string,
  onCreate?: (request: CreateExampleProjectRequest) => void,
) =>
  http.post('*/api/organizations/:orgId/projects/example', async ({ request }) => {
    onCreate?.((await request.json()) as CreateExampleProjectRequest);
    return HttpResponse.json({ key }, { status: 201 });
  });

/** Answers `POST /api/organizations/:orgId/projects` with an API error. */
export const projectCreationFails = (status: number, code: string) =>
  http.post('*/api/organizations/:orgId/projects', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: code, code }, { status }),
  );

/**
 * Accepts `PUT` and `DELETE /api/organizations/:orgId/projects/:key/favorite`.
 * @param onChange Called with the key and the new state of the mark.
 */
export const favoriteAccepted = (onChange?: (key: string, isFavorite: boolean) => void) => [
  http.put('*/api/organizations/:orgId/projects/:key/favorite', ({ params }) => {
    onChange?.(String(params.key), true);
    return new HttpResponse(null, { status: 204 });
  }),
  http.delete('*/api/organizations/:orgId/projects/:key/favorite', ({ params }) => {
    onChange?.(String(params.key), false);
    return new HttpResponse(null, { status: 204 });
  }),
];

/** Answers `PUT` and `DELETE` of the favorite mark with an API error. */
export const favoriteFails = (status = 500) => [
  http.put('*/api/organizations/:orgId/projects/:key/favorite', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  ),
  http.delete('*/api/organizations/:orgId/projects/:key/favorite', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  ),
];

/** Accepts `PUT /api/organizations/:orgId/projects/:key/visit` and reports the key. */
export const projectVisitsAccepted = (onVisit?: (key: string) => void) =>
  http.put('*/api/organizations/:orgId/projects/:key/visit', ({ params }) => {
    onVisit?.(String(params.key));
    return new HttpResponse(null, { status: 204 });
  });

/**
 * Answers `GET /api/organizations/:orgId/projects/:key` with the project, or `404 PROJECT_NOT_FOUND` for other keys.
 * @param access What the viewer may do in the project. Lead with every action by default.
 */
export const projectDetailIs = (project: ProjectSummary, access: ProjectAccess = LEAD_ACCESS) =>
  http.get('*/api/organizations/:orgId/projects/:key', ({ params }) =>
    params.key === project.key
      ? HttpResponse.json({ ...project, myRole: access.role, access })
      : HttpResponse.json(
          {
            statusCode: 404,
            error: 'Not Found',
            message: 'Not found',
            code: 'PROJECT_NOT_FOUND',
          },
          { status: 404 },
        ),
  );
