import { describe, expect, it } from 'vitest';
import {
  backlogResponseSchema,
  createIssueRequestSchema,
  issueErrorCodeSchema,
  issueSummarySchema,
  moveIssueRequestSchema,
  updateIssueRequestSchema,
  issueDetailSchema,
  acceptanceCriterionSchema,
  ISSUE_ERROR_CODES,
  blockIssueRequestSchema,
  BLOCK_REASON_MAX,
} from './issues.js';

describe('createIssueRequestSchema', () => {
  it.each(['epic', 'story', 'task', 'bug'])('accepts type %s with estimate 3', (type) => {
    const result = createIssueRequestSchema.safeParse({ type, title: 'Login', storyPoints: 3 });
    expect(result.success).toBe(true);
  });

  it('accepts a request without estimate', () => {
    expect(createIssueRequestSchema.safeParse({ type: 'task', title: 'Login' }).success).toBe(true);
  });

  it('accepts null estimate', () => {
    const result = createIssueRequestSchema.safeParse({
      type: 'task',
      title: 'Login',
      storyPoints: null,
    });
    expect(result.success).toBe(true);
  });

  it('trims spaces around the title', () => {
    const result = createIssueRequestSchema.safeParse({ type: 'task', title: '  Login  ' });
    expect(result.success && result.data.title).toBe('Login');
  });

  it('accepts a title of 255 characters', () => {
    const title = 'a'.repeat(255);
    expect(createIssueRequestSchema.safeParse({ type: 'task', title }).success).toBe(true);
  });

  it('rejects a title of 256 characters', () => {
    const title = 'a'.repeat(256);
    expect(createIssueRequestSchema.safeParse({ type: 'task', title }).success).toBe(false);
  });

  it.each(['', '   '])('rejects the empty title %j', (title) => {
    expect(createIssueRequestSchema.safeParse({ type: 'task', title }).success).toBe(false);
  });

  it.each([123, null, undefined, ['Login']])('rejects the non-string title %j', (title) => {
    expect(createIssueRequestSchema.safeParse({ type: 'task', title }).success).toBe(false);
  });

  it('rejects the subtask type', () => {
    expect(createIssueRequestSchema.safeParse({ type: 'subtask', title: 'Login' }).success).toBe(
      false,
    );
  });

  it('rejects a missing type', () => {
    expect(createIssueRequestSchema.safeParse({ title: 'Login' }).success).toBe(false);
  });

  it.each([0, 4, 34, 2.5])('rejects the estimate %s', (storyPoints) => {
    const result = createIssueRequestSchema.safeParse({
      type: 'task',
      title: 'Login',
      storyPoints,
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    const result = createIssueRequestSchema.safeParse({
      type: 'task',
      title: 'Login',
      status: 'done',
    });
    expect(result.success).toBe(false);
  });
});

describe('backlogResponseSchema', () => {
  const issue = {
    id: '0b0f6f1e-7b5a-4c1e-9a53-6a3c2f7c1d11',
    key: 'TKT-1',
    number: 1,
    type: 'task',
    title: 'Login',
    status: 'backlog',
    priority: 'medium',
    storyPoints: null,
    blocker: null,
    assigneeId: null,
    epicId: null,
    labelIds: [],
    ready: false,
  };
  const uuid = '7d1c2a40-3b5e-4f6a-8c9d-0e1f2a3b4c5d';

  const parseIssue = (override: Record<string, unknown>) =>
    backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [{ ...issue, ...override }] }],
    });

  it('keeps assignee, epic, labels and readiness of a backlog issue', () => {
    const result = parseIssue({
      assigneeId: 'user-vera',
      epicId: uuid,
      labelIds: [uuid],
      ready: true,
    });
    expect(result.success && result.data.sections[0]?.issues[0]).toMatchObject({
      assigneeId: 'user-vera',
      epicId: uuid,
      labelIds: [uuid],
      ready: true,
    });
  });

  it('accepts an issue without assignee, epic and labels', () => {
    expect(parseIssue({}).success).toBe(true);
  });

  it.each(['assigneeId', 'epicId', 'labelIds', 'ready'])('rejects an issue without %s', (key) => {
    const { [key]: _omitted, ...rest } = issue as Record<string, unknown>;
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [rest] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an epicId that is not a UUID', () => {
    expect(parseIssue({ epicId: 'TKT-1' }).success).toBe(false);
  });

  it('rejects a label id that is not a UUID', () => {
    expect(parseIssue({ labelIds: [uuid, 'backend'] }).success).toBe(false);
  });

  it('rejects a non-boolean ready', () => {
    expect(parseIssue({ ready: 'yes' }).success).toBe(false);
  });

  it('accepts a backlog section without issues', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [] }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts a backlog section with issue TKT-1', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [issue] }],
    });
    expect(result.success && result.data.sections[0]?.issues[0]?.key).toBe('TKT-1');
  });

  const plannedSprint = {
    id: uuid,
    number: 1,
    name: 'Спринт 1',
    status: 'planned',
    goal: null,
    committedPoints: null,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  };

  it('accepts an active sprint section with its goal and commitment', () => {
    const activeSprint = {
      ...plannedSprint,
      status: 'active',
      goal: 'Запустить онбординг',
      committedPoints: 8,
    };
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'sprint', sprint: activeSprint, issues: [] }],
    });
    expect(result.success && result.data.sections[0]).toEqual({
      kind: 'sprint',
      sprint: activeSprint,
      issues: [],
    });
  });

  it('accepts a sprint section with the sprint data and no issues', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [
        { kind: 'sprint', sprint: plannedSprint, issues: [] },
        { kind: 'backlog', issues: [] },
      ],
    });
    expect(result.success).toBe(true);
    expect(result.success && result.data.sections[0]).toEqual({
      kind: 'sprint',
      sprint: plannedSprint,
      issues: [],
    });
  });

  it('rejects a sprint section without the sprint', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'sprint', issues: [] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a section of unknown kind', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'archive', issues: [] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an issue without key', () => {
    const { key: _key, ...withoutKey } = issue;
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [withoutKey] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an estimate outside the scale in the response', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: [{ ...issue, storyPoints: 4 }] }],
    });
    expect(result.success).toBe(false);
  });
});

describe('backlogResponseSchema velocity', () => {
  const parse = (body: Record<string, unknown>) =>
    backlogResponseSchema.safeParse({
      sections: [{ kind: 'backlog', issues: [] }],
      velocitySprints: 0,
      ...body,
    });

  it('accepts velocity null', () => {
    expect(parse({ velocity: null }).success).toBe(true);
  });

  it('keeps a fractional velocity unrounded', () => {
    const result = parse({ velocity: 62 / 3 });
    expect(result.success && result.data.velocity).toBe(20.666666666666668);
  });

  it('accepts velocity 0', () => {
    expect(parse({ velocity: 0 }).success).toBe(true);
  });

  it('rejects a response without velocity', () => {
    expect(backlogResponseSchema.safeParse({ velocitySprints: 0, sections: [] }).success).toBe(
      false,
    );
  });

  it('rejects a negative velocity', () => {
    expect(parse({ velocity: -1 }).success).toBe(false);
  });

  it.each([0, 3])('keeps velocitySprints %s', (velocitySprints) => {
    const result = parse({ velocity: null, velocitySprints });
    expect(result.success && result.data.velocitySprints).toBe(velocitySprints);
  });

  it('rejects a response without velocitySprints', () => {
    const response = { velocity: null, sections: [] };
    expect(backlogResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([-1, 1.5])('rejects velocitySprints %s', (velocitySprints) => {
    expect(parse({ velocity: null, velocitySprints }).success).toBe(false);
  });
});

describe('issueSummarySchema', () => {
  const summary = {
    id: '0b0f6f1e-7b5a-4c1e-9a53-6a3c2f7c1d11',
    key: 'TKT-1',
    number: 1,
    type: 'task',
    title: 'Login',
    status: 'backlog',
    priority: 'medium',
    storyPoints: 3,
    blocker: null,
  };

  it('accepts a valid summary', () => {
    expect(issueSummarySchema.safeParse(summary).success).toBe(true);
  });

  it('accepts a summary blocked with a linked issue and without one', () => {
    const blockingIssue = { id: summary.id, key: 'TKT-2', title: 'Design' };
    const linked = { ...summary, blocker: { reason: 'Ждём дизайн', blockingIssue } };
    const unlinked = { ...summary, blocker: { reason: 'Ждём дизайн', blockingIssue: null } };
    expect(issueSummarySchema.safeParse(linked).success).toBe(true);
    expect(issueSummarySchema.safeParse(unlinked).success).toBe(true);
  });

  it('rejects a summary without blocker and a block without reason', () => {
    const { blocker: _blocker, ...withoutBlocker } = summary;
    expect(issueSummarySchema.safeParse(withoutBlocker).success).toBe(false);
    const noReason = { ...summary, blocker: { blockingIssue: null } };
    expect(issueSummarySchema.safeParse(noReason).success).toBe(false);
  });

  it('rejects an estimate outside the scale', () => {
    expect(issueSummarySchema.safeParse({ ...summary, storyPoints: 34 }).success).toBe(false);
  });

  it.each([
    { id: 'x' },
    { key: 5 },
    { number: 0 },
    { number: -1 },
    { number: 1.5 },
    { type: 'subtask' },
    { title: 5 },
    { status: 'closed' },
    { priority: 'critical' },
    { storyPoints: undefined },
  ])('rejects the invalid field %j', (override) => {
    expect(issueSummarySchema.safeParse({ ...summary, ...override }).success).toBe(false);
  });
});

describe('backlogResponseSchema structure', () => {
  it('rejects a non-array sections value', () => {
    expect(
      backlogResponseSchema.safeParse({ velocity: null, velocitySprints: 0, sections: {} }).success,
    ).toBe(false);
  });

  it('rejects a non-array issues value', () => {
    const result = backlogResponseSchema.safeParse({
      velocity: null,
      velocitySprints: 0,
      sections: [{ kind: 'backlog', issues: {} }],
    });
    expect(result.success).toBe(false);
  });
});

describe('issueErrorCodeSchema', () => {
  it('accepts EPIC_CANNOT_BE_ESTIMATED', () => {
    expect(issueErrorCodeSchema.safeParse('EPIC_CANNOT_BE_ESTIMATED').success).toBe(true);
  });

  it.each(['ISSUE_NOT_FOUND', 'ANCHOR_ISSUE_NOT_FOUND', 'ISSUE_CANNOT_FOLLOW_ITSELF'])(
    'accepts %s',
    (code) => {
      expect(issueErrorCodeSchema.safeParse(code).success).toBe(true);
    },
  );

  it('rejects an unknown code', () => {
    expect(issueErrorCodeSchema.safeParse('UNKNOWN').success).toBe(false);
  });
});

describe('moveIssueRequestSchema', () => {
  it('accepts an anchor issue uuid', () => {
    const body = { afterIssueId: '3f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c' };
    expect(moveIssueRequestSchema.safeParse(body).success).toBe(true);
  });

  it('accepts null to move an issue to the top', () => {
    expect(moveIssueRequestSchema.safeParse({ afterIssueId: null }).success).toBe(true);
  });

  it('rejects an empty object', () => {
    expect(moveIssueRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects a non-uuid anchor', () => {
    expect(moveIssueRequestSchema.safeParse({ afterIssueId: 'TKT-1' }).success).toBe(false);
  });

  it('rejects an extra field', () => {
    const body = { afterIssueId: null, position: 1 };
    expect(moveIssueRequestSchema.safeParse(body).success).toBe(false);
  });

  it('accepts a sprint uuid and keeps it', () => {
    const body = { sprintId: '7d1c2a40-3b5e-4f6a-8c9d-0e1f2a3b4c5d', afterIssueId: null };
    const result = moveIssueRequestSchema.safeParse(body);
    expect(result.success && result.data).toEqual(body);
  });

  it('turns a missing sprintId into null', () => {
    const result = moveIssueRequestSchema.safeParse({ afterIssueId: null });
    expect(result.success && result.data).toEqual({ sprintId: null, afterIssueId: null });
  });

  it('accepts sprintId null', () => {
    expect(moveIssueRequestSchema.safeParse({ sprintId: null, afterIssueId: null }).success).toBe(
      true,
    );
  });

  it('rejects a non-uuid sprintId', () => {
    expect(moveIssueRequestSchema.safeParse({ sprintId: 'abc', afterIssueId: null }).success).toBe(
      false,
    );
  });
});

describe('sprint planning error codes', () => {
  it.each(['SPRINT_NOT_FOUND', 'SPRINT_NOT_PLANNED', 'EPIC_CANNOT_BE_IN_SPRINT'])(
    'contains %s',
    (code) => {
      expect(ISSUE_ERROR_CODES).toContain(code);
      expect(issueErrorCodeSchema.safeParse(code).success).toBe(true);
    },
  );
});

const uuid = '3f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c';
const parseUpdate = (body: unknown) => updateIssueRequestSchema.safeParse(body);

describe('updateIssueRequestSchema', () => {
  it('accepts a change of priority only', () => {
    expect(parseUpdate({ priority: 'high' }).success).toBe(true);
  });

  it.each([
    ['storyPoints', null],
    ['description', null],
    ['assigneeId', null],
    ['epicId', null],
    ['labelIds', []],
    ['title', 'New title'],
    ['status', 'done'],
    ['type', 'epic'],
    ['assigneeId', uuid],
    ['epicId', uuid],
    ['labelIds', [uuid]],
  ])('accepts %s = %j', (field, value) => {
    expect(parseUpdate({ [field]: value }).success).toBe(true);
  });

  it('accepts a description document', () => {
    const description = { type: 'doc', content: [{ type: 'paragraph' }] };
    expect(parseUpdate({ description }).success).toBe(true);
  });

  it('rejects a description with a javascript link', () => {
    const description = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'x',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    };
    expect(parseUpdate({ description }).success).toBe(false);
  });

  it('rejects an empty body', () => {
    expect(parseUpdate({}).success).toBe(false);
  });

  it.each([
    ['reporter', { userId: 'u', name: 'A', avatarUrl: null }],
    ['sprint', null],
    ['key', 'TKT-2'],
  ])('rejects the read-only field %s', (field, value) => {
    expect(parseUpdate({ priority: 'high', [field]: value }).success).toBe(false);
  });

  it('rejects a read-only field sent alone', () => {
    expect(parseUpdate({ sprint: null }).success).toBe(false);
  });

  it('accepts two criteria and trims their text', () => {
    const result = parseUpdate({
      acceptanceCriteria: [
        { text: '  first  ', done: false },
        { text: 'second', done: true },
      ],
    });
    expect(result.success && result.data.acceptanceCriteria).toEqual([
      { text: 'first', done: false },
      { text: 'second', done: true },
    ]);
  });

  it('accepts an empty list of criteria', () => {
    expect(parseUpdate({ acceptanceCriteria: [] }).success).toBe(true);
  });

  it('rejects a criterion of spaces', () => {
    expect(parseUpdate({ acceptanceCriteria: [{ text: '   ', done: false }] }).success).toBe(false);
  });

  it('accepts a criterion of 500 characters and rejects 501', () => {
    const criterion = (length: number) => ({ text: 'a'.repeat(length), done: false });
    expect(parseUpdate({ acceptanceCriteria: [criterion(500)] }).success).toBe(true);
    expect(parseUpdate({ acceptanceCriteria: [criterion(501)] }).success).toBe(false);
  });

  it('rejects a criterion without done or with an extra field', () => {
    expect(parseUpdate({ acceptanceCriteria: [{ text: 'a' }] }).success).toBe(false);
    expect(parseUpdate({ acceptanceCriteria: [{ text: 'a', done: false, id: 1 }] }).success).toBe(
      false,
    );
  });

  it('accepts 50 criteria and rejects 51', () => {
    const list = (length: number) => Array.from({ length }, () => ({ text: 'step', done: false }));
    expect(parseUpdate({ acceptanceCriteria: list(50) }).success).toBe(true);
    expect(parseUpdate({ acceptanceCriteria: list(51) }).success).toBe(false);
  });

  it('accepts 10 labels and rejects 11', () => {
    const ids = (length: number) => Array.from({ length }, () => uuid);
    expect(parseUpdate({ labelIds: ids(10) }).success).toBe(true);
    expect(parseUpdate({ labelIds: ids(11) }).success).toBe(false);
  });

  it('rejects a non-uuid label, assignee and epic', () => {
    expect(parseUpdate({ labelIds: ['x'] }).success).toBe(false);
    expect(parseUpdate({ assigneeId: 'x' }).success).toBe(false);
    expect(parseUpdate({ epicId: 'TKT-1' }).success).toBe(false);
  });

  it('rejects an empty title and a title of 256 characters', () => {
    expect(parseUpdate({ title: '   ' }).success).toBe(false);
    expect(parseUpdate({ title: 'a'.repeat(256) }).success).toBe(false);
  });

  it('rejects estimate 4, status closed and priority critical', () => {
    expect(parseUpdate({ storyPoints: 4 }).success).toBe(false);
    expect(parseUpdate({ status: 'closed' }).success).toBe(false);
    expect(parseUpdate({ priority: 'critical' }).success).toBe(false);
  });
});

describe('acceptanceCriterionSchema', () => {
  it('accepts a criterion', () => {
    expect(acceptanceCriterionSchema.safeParse({ text: 'Works', done: true }).success).toBe(true);
  });
});

describe('issueDetailSchema', () => {
  const newIssue = {
    id: uuid,
    key: 'TKT-1',
    number: 1,
    type: 'task',
    title: 'Set up CI',
    status: 'backlog',
    priority: 'medium',
    storyPoints: 3,
    blocker: null,
    description: null,
    acceptanceCriteria: [],
    assignee: null,
    reporter: { userId: 'u1', name: 'Anna', avatarUrl: null },
    epic: null,
    labels: [],
    sprint: null,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
  };

  it('accepts the card of a new issue', () => {
    expect(issueDetailSchema.safeParse(newIssue).success).toBe(true);
  });

  it('accepts a deleted reporter as null', () => {
    expect(issueDetailSchema.safeParse({ ...newIssue, reporter: null }).success).toBe(true);
  });

  it('accepts an issue with epic, assignee, labels and criteria', () => {
    const card = {
      ...newIssue,
      assignee: { userId: 'u2', name: 'Vera', avatarUrl: 'https://cdn.example.com/a.png' },
      epic: { id: uuid, key: 'TKT-9', title: 'Epic' },
      labels: [{ id: uuid, name: 'backend', color: 'blue' }],
      acceptanceCriteria: [{ text: 'Works', done: false }],
      description: { type: 'doc', content: [{ type: 'paragraph' }] },
    };
    expect(issueDetailSchema.safeParse(card).success).toBe(true);
  });

  it('accepts a blocked card and rejects a card without blocker', () => {
    const blocked = {
      ...newIssue,
      blocker: {
        reason: 'Ждём дизайн',
        blockingIssue: { id: uuid, key: 'TKT-2', title: 'Design' },
      },
    };
    expect(issueDetailSchema.safeParse(blocked).success).toBe(true);
    const { blocker: _blocker, ...card } = newIssue;
    expect(issueDetailSchema.safeParse(card).success).toBe(false);
  });

  const releaseSprint = { id: uuid, number: 1, name: 'Релиз 1.0', status: 'planned' };

  it('accepts a card in a sprint and keeps the sprint name', () => {
    const result = issueDetailSchema.safeParse({ ...newIssue, sprint: releaseSprint });
    expect(result.success && result.data.sprint).toEqual(releaseSprint);
  });

  it('rejects a sprint without a name', () => {
    const { name: _name, ...sprint } = releaseSprint;
    expect(issueDetailSchema.safeParse({ ...newIssue, sprint }).success).toBe(false);
  });

  it('rejects a card without labels', () => {
    const { labels: _labels, ...card } = newIssue;
    expect(issueDetailSchema.safeParse(card).success).toBe(false);
  });
});

describe('ISSUE_ERROR_CODES additions', () => {
  it.each([
    'EPIC_CANNOT_HAVE_EPIC',
    'EPIC_HAS_CHILDREN',
    'EPIC_NOT_FOUND',
    'ASSIGNEE_NOT_ELIGIBLE',
    'LABEL_NOT_FOUND',
    'LABEL_NAME_TAKEN',
    'BLOCKING_ISSUE_NOT_FOUND',
  ])('contains %s', (code) => {
    expect(ISSUE_ERROR_CODES).toContain(code);
    expect(issueErrorCodeSchema.safeParse(code).success).toBe(true);
  });
});

describe('blockIssueRequestSchema', () => {
  const parse = (v: unknown) => blockIssueRequestSchema.safeParse(v);

  it('trims the reason', () => {
    const result = parse({ reason: '  Ждём дизайн  ', blockingIssueId: null });
    expect(result.success && result.data.reason).toBe('Ждём дизайн');
  });

  it('accepts a reason of 500 characters and a uuid link', () => {
    expect(BLOCK_REASON_MAX).toBe(500);
    expect(parse({ reason: 'a'.repeat(500), blockingIssueId: uuid }).success).toBe(true);
  });

  it('rejects a blank reason and a reason of 501 characters', () => {
    expect(parse({ reason: '   ', blockingIssueId: null }).success).toBe(false);
    expect(parse({ reason: 'a'.repeat(501), blockingIssueId: null }).success).toBe(false);
  });

  it('rejects a body without blockingIssueId, a non-uuid link and an extra field', () => {
    expect(parse({ reason: 'Ждём дизайн' }).success).toBe(false);
    expect(parse({ reason: 'Ждём дизайн', blockingIssueId: 'TKT-1' }).success).toBe(false);
    expect(parse({ reason: 'Ждём', blockingIssueId: null, extra: 1 }).success).toBe(false);
  });
});
