import { describe, expect, it } from 'vitest';
import {
  backlogResponseSchema,
  createIssueRequestSchema,
  issueErrorCodeSchema,
  issueSummarySchema,
  moveIssueRequestSchema,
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
  };

  it('accepts a backlog section without issues', () => {
    const result = backlogResponseSchema.safeParse({ sections: [{ kind: 'backlog', issues: [] }] });
    expect(result.success).toBe(true);
  });

  it('accepts a backlog section with issue TKT-1', () => {
    const result = backlogResponseSchema.safeParse({
      sections: [{ kind: 'backlog', issues: [issue] }],
    });
    expect(result.success && result.data.sections[0]?.issues[0]?.key).toBe('TKT-1');
  });

  it('rejects a section of unknown kind', () => {
    const result = backlogResponseSchema.safeParse({ sections: [{ kind: 'sprint', issues: [] }] });
    expect(result.success).toBe(false);
  });

  it('rejects an issue without key', () => {
    const { key: _key, ...withoutKey } = issue;
    const result = backlogResponseSchema.safeParse({
      sections: [{ kind: 'backlog', issues: [withoutKey] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an estimate outside the scale in the response', () => {
    const result = backlogResponseSchema.safeParse({
      sections: [{ kind: 'backlog', issues: [{ ...issue, storyPoints: 4 }] }],
    });
    expect(result.success).toBe(false);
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
  };

  it('accepts a valid summary', () => {
    expect(issueSummarySchema.safeParse(summary).success).toBe(true);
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
    expect(backlogResponseSchema.safeParse({ sections: {} }).success).toBe(false);
  });

  it('rejects a non-array issues value', () => {
    const result = backlogResponseSchema.safeParse({ sections: [{ kind: 'backlog', issues: {} }] });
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
});
