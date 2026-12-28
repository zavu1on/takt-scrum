import type { IssueCard } from '@/entities/issue';
import type {
  BacklogIssue,
  BacklogResponse,
  BlockIssueRequest,
  BoardIssue,
  BoardResponse,
  MoveIssueOnBoardRequest,
  CreateIssueRequest,
  IssueSearchResult,
  IssueSummary,
  Label,
  MoveIssueRequest,
  MyIssue,
  SprintBacklogSection,
  Sprint,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

/**
 * The body of `PATCH .../issues/:issueRef`. It is written by hand because `z.infer` of
 * `updateIssueRequestSchema` fails with TS2589: the rich text schema is recursive.
 */
export interface UpdateIssueRequest {
  title?: string;
  description?: IssueCard['description'];
  acceptanceCriteria?: IssueCard['acceptanceCriteria'];
  type?: IssueCard['type'];
  status?: IssueCard['status'];
  priority?: IssueCard['priority'];
  storyPoints?: IssueCard['storyPoints'];
  assigneeId?: string | null;
  epicId?: string | null;
  labelIds?: string[];
}

let counter = 0;

/** An issue as the backlog returns it. Task `TKT-n` without an estimate by default. */
export function makeIssue(overrides: Partial<BacklogIssue> = {}): BacklogIssue {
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
    blocker: null,
    assigneeId: null,
    epicId: null,
    labelIds: [],
    ready: false,
    ...overrides,
  };
}

let sprintCounter = 0;

/** A planned sprint «Спринт n» of 4–17 January 2027 by default. */
export function makeSprint(overrides: Partial<Sprint> = {}): Sprint {
  sprintCounter += 1;
  return {
    id: `6d2e3f63-7b1b-4b4c-8e72-${String(sprintCounter).padStart(12, '0')}`,
    number: sprintCounter,
    name: `Спринт ${sprintCounter}`,
    status: 'planned',
    goal: null,
    committedPoints: null,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
    ...overrides,
  };
}

/** A backlog section of a planned sprint. */
export function makeSprintSection(
  sprint: Sprint = makeSprint(),
  issues: BacklogIssue[] = [],
): SprintBacklogSection {
  return { kind: 'sprint', sprint, issues };
}

/**
 * Answers `GET .../projects/:key/backlog` with one backlog section holding the given issues.
 * An issue without the filter fields gets the defaults of a new issue: no assignee, epic or labels.
 */
export const backlogIs = (issues: (IssueSummary | BacklogIssue)[]) =>
  http.get('*/api/organizations/:orgId/projects/:key/backlog', () => {
    const body: BacklogResponse = {
      sections: [
        {
          kind: 'backlog',
          issues: issues.map((issue) => ({
            assigneeId: null,
            epicId: null,
            labelIds: [],
            ready: false,
            ...issue,
          })),
        },
      ],
      velocity: null,
      velocitySprints: 0,
    };
    return HttpResponse.json(body);
  });

/** Answers `GET .../projects/:key/backlog` with the given sections as they are. */
export const backlogSectionsAre = (
  sections: BacklogResponse['sections'],
  velocity: number | null = null,
  velocitySprints = velocity === null ? 0 : 3,
) =>
  http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
    HttpResponse.json({ sections, velocity, velocitySprints } satisfies BacklogResponse),
  );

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
        blocker: null,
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

/** An issue card as `GET .../issues/:issueRef` returns it. A new task: backlog, medium, no extras. */
export function makeIssueDetail(overrides: Partial<IssueCard> = {}): IssueCard {
  return {
    ...makeIssue(),
    description: null,
    acceptanceCriteria: [],
    assignee: null,
    reporter: { userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11', name: 'Анна', avatarUrl: null },
    epic: null,
    labels: [],
    sprint: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

const ISSUE_PATH = '*/api/organizations/:orgId/projects/:key/issues/:issueRef';

/** Answers `GET .../issues/:issueRef` with the given card. */
export const issueDetailIs = (detail: IssueCard) =>
  http.get(ISSUE_PATH, () => HttpResponse.json(detail));

/** Answers `GET .../issues/:issueRef` with an API error. */
export const issueDetailFails = (status = 500) =>
  http.get(ISSUE_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** Answers `GET .../issues/:issueRef` with `404 ISSUE_NOT_FOUND`. */
export const issueNotFound = () =>
  http.get(ISSUE_PATH, () =>
    HttpResponse.json(
      { statusCode: 404, error: 'Not Found', message: 'Issue not found', code: 'ISSUE_NOT_FOUND' },
      { status: 404 },
    ),
  );

/**
 * Answers `PATCH .../issues/:issueRef` with the card after the change and reports the request.
 * Scalar fields, `description` and `acceptanceCriteria` are applied as sent. `labelIds` are
 * resolved against `options.labels`. `options.apply` returns the rest, like a new assignee or epic.
 */
export const issueUpdates = (
  base: IssueCard,
  onUpdate?: (request: UpdateIssueRequest) => void,
  options: {
    labels?: Label[];
    apply?: (request: UpdateIssueRequest) => Partial<IssueCard>;
  } = {},
) =>
  http.patch(ISSUE_PATH, async ({ request }) => {
    const body = (await request.json()) as UpdateIssueRequest;
    onUpdate?.(body);
    const { labelIds, assigneeId: _assignee, epicId: _epic, ...scalars } = body;
    const labels = labelIds
      ? labelIds.flatMap((id) => options.labels?.find((label) => label.id === id) ?? [])
      : base.labels;
    const updated: IssueCard = {
      ...base,
      ...scalars,
      labels,
      ...options.apply?.(body),
    } as IssueCard;
    return HttpResponse.json(updated);
  });

/** Answers `PATCH .../issues/:issueRef` with an API error. */
export const issueUpdateFails = (status = 500, code?: string) =>
  http.patch(ISSUE_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** Answers `GET .../projects/:key/labels` with the given labels. */
export const labelsAre = (labels: Label[]) =>
  http.get('*/api/organizations/:orgId/projects/:key/labels', () => HttpResponse.json(labels));

let labelCounter = 0;

/** A label with a generated id. */
export function makeLabel(overrides: Partial<Label> = {}): Label {
  labelCounter += 1;
  return {
    id: `8c3e4f74-8c2a-4c5d-9f83-${String(labelCounter).padStart(12, '0')}`,
    name: `метка-${labelCounter}`,
    color: 'violet',
    ...overrides,
  };
}

/** Answers `POST .../projects/:key/labels` with `201` and the created label, and reports the name. */
export const labelIsCreated = (
  onCreate?: (name: string) => void,
  color: Label['color'] = 'violet',
) =>
  http.post('*/api/organizations/:orgId/projects/:key/labels', async ({ request }) => {
    const { name } = (await request.json()) as { name: string };
    onCreate?.(name);
    return HttpResponse.json(makeLabel({ name, color }), { status: 201 });
  });

const BLOCKER_PATH = `${ISSUE_PATH}/blocker`;

/**
 * Answers `PUT .../issues/:issueRef/blocker` with the card of `base` blocked as asked, and reports
 * the request. `candidates` are the issues the blocking issue id is resolved against.
 */
export const issueIsBlocked = (
  base: IssueCard,
  candidates: IssueSummary[] = [],
  onBlock?: (request: BlockIssueRequest) => void,
) =>
  http.put(BLOCKER_PATH, async ({ request }) => {
    const body = (await request.json()) as BlockIssueRequest;
    onBlock?.(body);
    const blocking = candidates.find((issue) => issue.id === body.blockingIssueId);
    const blocked: IssueCard = {
      ...base,
      blocker: {
        reason: body.reason.trim(),
        blockingIssue: blocking
          ? { id: blocking.id, key: blocking.key, title: blocking.title }
          : null,
      },
    };
    return HttpResponse.json(blocked);
  });

/** Answers `PUT .../issues/:issueRef/blocker` with an API error. */
export const blockingFails = (status = 500, code?: string) =>
  http.put(BLOCKER_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** Answers `DELETE .../issues/:issueRef/blocker` with an API error. */
export const unblockingFails = (status = 500) =>
  http.delete(BLOCKER_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** Answers `DELETE .../issues/:issueRef` with `204` and reports the deleted issue ref. */
export const issueIsDeleted = (onDelete?: (issueRef: string) => void) =>
  http.delete(ISSUE_PATH, ({ params }) => {
    onDelete?.(String(params.issueRef));
    return new HttpResponse(null, { status: 204 });
  });

/** Answers `DELETE .../issues/:issueRef` with an API error. */
export const deletionFails = (status = 500, code?: string) =>
  http.delete(ISSUE_PATH, () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** A search result as `GET .../issues/search` returns it. Task `TKT-1` of the project `Takt` by default. */
export function makeSearchResult(overrides: Partial<IssueSearchResult> = {}): IssueSearchResult {
  counter += 1;
  return {
    id: `7c1c2d52-6a0e-4a3b-9d61-${String(counter).padStart(12, '0')}`,
    key: 'TKT-1',
    type: 'task',
    title: 'Падает вход',
    project: { key: 'TKT', name: 'Takt' },
    ...overrides,
  };
}

/** Answers `GET .../issues/search` with the given results and reports the text of every request. */
export const issueSearchIs = (
  results: IssueSearchResult[],
  onRequest?: (q: string | null) => void,
) =>
  http.get('*/api/organizations/:orgId/issues/search', ({ request }) => {
    onRequest?.(new URL(request.url).searchParams.get('q'));
    return HttpResponse.json(results);
  });

/** Answers `GET .../issues/search` with an API error. */
export const issueSearchFails = (status = 500) =>
  http.get('*/api/organizations/:orgId/issues/search', () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** An issue of the board. Task `TKT-n` in To Do without an assignee or labels by default. */
export function makeBoardIssue(overrides: Partial<BoardIssue> = {}): BoardIssue {
  const { assigneeId: _a, labelIds: _l, ready: _r, ...summary } = makeIssue();
  return { ...summary, status: 'todo', assignee: null, labels: [], aging: null, ...overrides };
}

/** Answers `GET .../projects/:key/board` with an active sprint holding the given issues. */
export const boardIs = (issues: BoardIssue[], onRead?: () => void) =>
  http.get('*/api/organizations/:orgId/projects/:key/board', () => {
    onRead?.();
    const board: BoardResponse = { sprint: makeSprint({ status: 'active' }), issues };
    return HttpResponse.json(board);
  });

/** Answers `GET .../projects/:key/board` with the given sprint, or `null`, and no issues. */
export const boardSprintIs = (sprint: Sprint | null) =>
  http.get('*/api/organizations/:orgId/projects/:key/board', () =>
    HttpResponse.json({ sprint, issues: [] } satisfies BoardResponse),
  );

/** Answers `PUT .../issues/:issueRef/board-status` with `204` and reports the request. */
export const issueIsMovedOnBoard = (
  onMove?: (issueRef: string, request: MoveIssueOnBoardRequest) => void,
) =>
  http.put(
    '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
    async ({ request, params }) => {
      onMove?.(String(params.issueRef), (await request.json()) as MoveIssueOnBoardRequest);
      return new HttpResponse(null, { status: 204 });
    },
  );

/** Answers `PUT .../issues/:issueRef/board-status` with an API error. */
export const issueMoveOnBoardFails = (status = 500, code?: string) =>
  http.put('*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status', () =>
    HttpResponse.json(
      { statusCode: status, error: 'Error', message: code ?? 'Failed', code },
      { status },
    ),
  );

/** An open issue as `GET /api/organizations/:orgId/my-issues` returns it, of the project `TKT`. */
export function makeMyIssue(overrides: Partial<MyIssue> = {}): MyIssue {
  const { ready: _ready, ...issue } = makeIssue({ status: 'todo' });
  return { ...issue, projectKey: 'TKT', activeSprint: null, ...overrides };
}

const MY_ISSUES_PATH = '*/api/organizations/:orgId/my-issues';

/** Answers `GET /api/organizations/:orgId/my-issues` with the issues, in the given order. */
export const myIssuesAre = (issues: MyIssue[]) =>
  http.get(MY_ISSUES_PATH, () => HttpResponse.json({ issues }));

/** Answers `GET /api/organizations/:orgId/my-issues` with an API error. */
export const myIssuesFail = (status = 500) =>
  http.get(MY_ISSUES_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
