import { describe, expect, it } from 'vitest';
import {
  commentSchema,
  commentsResponseSchema,
  createCommentRequestSchema,
  updateCommentRequestSchema,
} from './comments.js';
import { ISSUE_ERROR_CODES } from './issues.js';

const body = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Looks good' }] }],
};

const comment = {
  id: '3f2b8c1e-5a4d-4c7e-9b1a-2d6e8f0a1b3c',
  body,
  author: { userId: 'u1', name: 'Vera', avatarUrl: null, formerMember: false },
  mentionedUserIds: [],
  createdAt: '2026-12-14T10:00:00.000Z',
  editedAt: null,
};

describe('commentSchema', () => {
  it('accepts a comment of a current member', () => {
    expect(commentSchema.safeParse(comment).success).toBe(true);
  });

  it('accepts a comment without author', () => {
    expect(commentSchema.safeParse({ ...comment, author: null }).success).toBe(true);
  });

  it('accepts an edited comment', () => {
    const edited = { ...comment, editedAt: '2026-12-14T11:00:00.000Z' };
    expect(commentSchema.safeParse(edited).success).toBe(true);
  });

  it('rejects an author without formerMember', () => {
    const author = { userId: 'u1', name: 'Vera', avatarUrl: null };
    expect(commentSchema.safeParse({ ...comment, author }).success).toBe(false);
  });

  it('accepts a list of comments', () => {
    expect(commentsResponseSchema.safeParse([comment, comment]).success).toBe(true);
  });
});

describe.each([
  ['createCommentRequestSchema', createCommentRequestSchema],
  ['updateCommentRequestSchema', updateCommentRequestSchema],
])('%s', (_name, schema) => {
  it('accepts a document body', () => {
    expect(schema.safeParse({ body }).success).toBe(true);
  });

  it('rejects a request without body', () => {
    expect(schema.safeParse({}).success).toBe(false);
  });

  it('rejects an extra authorId field', () => {
    expect(schema.safeParse({ body, authorId: 'u1' }).success).toBe(false);
  });

  it('rejects an HTML string instead of a document', () => {
    expect(schema.safeParse({ body: '<p>Looks good</p>' }).success).toBe(false);
  });
});

describe('ISSUE_ERROR_CODES comment codes', () => {
  it.each(['COMMENT_NOT_FOUND', 'COMMENT_NOT_AUTHOR'])('contains %s', (code) => {
    expect(ISSUE_ERROR_CODES).toContain(code);
  });
});
