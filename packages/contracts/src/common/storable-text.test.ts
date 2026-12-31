import { describe, expect, it } from 'vitest';
import {
  blockIssueRequestSchema,
  changePasswordRequestSchema,
  completeSprintRequestSchema,
  createCheckInRequestSchema,
  createCommentRequestSchema,
  createIssueRequestSchema,
  createLabelRequestSchema,
  createOrganizationRequestSchema,
  createProjectRequestSchema,
  createRetroCardRequestSchema,
  createSprintRequestSchema,
  deleteAccountRequestSchema,
  isStorableText,
  issueSearchQuerySchema,
  resetPasswordRequestSchema,
  signInRequestSchema,
  signUpRequestSchema,
  startSprintRequestSchema,
  updateIssueRequestSchema,
  updateOrganizationRequestSchema,
  updateCommentRequestSchema,
  updateProfileRequestSchema,
  updateRetroCardRequestSchema,
} from '../index.js';

describe('isStorableText', () => {
  it.each([
    'а\u0000б',
    '\u0000аб',
    'аб\u0000',
    'а\ud800б',
    '\udc00аб',
    'аб\ud800',
    // Two halves in the wrong order are two lone surrogates.
    '\udc00\ud800',
  ])('rejects %j', (value) => {
    expect(isStorableText(value)).toBe(false);
  });

  it.each(['', 'Форма входа', 'Запуск 🚀', '🚀', 'строка\nвторая\tтретья'])(
    'accepts %j',
    (value) => {
      expect(isStorableText(value)).toBe(true);
    },
  );
});

const dates = { startDate: '2026-01-05', endDate: '2026-01-18' };
const account = { email: 'anna@example.com', password: 'password1', timezone: 'UTC' };

// One row per request field: the schema and a body with the text put into that field.
const nameFields = [
  ['sign-up name', signUpRequestSchema, (text: string) => ({ ...account, name: text })],
  ['profile name', updateProfileRequestSchema, (text: string) => ({ name: text })],
  [
    'new organization name',
    createOrganizationRequestSchema,
    (text: string) => ({ name: text, slug: 'acme' }),
  ],
  ['organization name', updateOrganizationRequestSchema, (text: string) => ({ name: text })],
  ['project name', createProjectRequestSchema, (text: string) => ({ name: text, key: 'TKT' })],
  [
    'project description',
    createProjectRequestSchema,
    (text: string) => ({ name: 'Takt', key: 'TKT', description: text }),
  ],
  ['sprint name', createSprintRequestSchema, (text: string) => ({ name: text, ...dates })],
  [
    'next sprint name',
    completeSprintRequestSchema,
    (text: string) => ({ openIssuesTo: 'next_sprint', newSprintName: text }),
  ],
  ['sprint goal', startSprintRequestSchema, (text: string) => ({ goal: text, ...dates })],
  ['label name', createLabelRequestSchema, (text: string) => ({ name: text })],
] as const;

const checkIn = { doneText: 'Вход', planText: 'Выход', blockersText: null, confidence: 3 };

const workTextFields = [
  ['new issue title', createIssueRequestSchema, (text: string) => ({ type: 'task', title: text })],
  ['issue title', updateIssueRequestSchema, (text: string) => ({ title: text })],
  [
    'acceptance criterion',
    updateIssueRequestSchema,
    (text: string) => ({ acceptanceCriteria: [{ text, done: false }] }),
  ],
  [
    'block reason',
    blockIssueRequestSchema,
    (text: string) => ({ reason: text, blockingIssueId: null }),
  ],
  ['check-in done', createCheckInRequestSchema, (text: string) => ({ ...checkIn, doneText: text })],
  ['check-in plan', createCheckInRequestSchema, (text: string) => ({ ...checkIn, planText: text })],
  [
    'check-in blockers',
    createCheckInRequestSchema,
    (text: string) => ({ ...checkIn, blockersText: text }),
  ],
  [
    'new retro card',
    createRetroCardRequestSchema,
    (text: string) => ({ column: 'try_next', text }),
  ],
  ['retro card', updateRetroCardRequestSchema, (text: string) => ({ text })],
] as const;

describe.each([...nameFields, ...workTextFields])('%s', (_field, schema, body) => {
  it.each(['а\u0000б', 'Форма входа\u0000', '\u0000Форма входа', 'а\ud800б', 'а\udc00б'])(
    'rejects %j',
    (value) => {
      expect(schema.safeParse(body(value)).success).toBe(false);
    },
  );

  it('keeps a whole emoji', () => {
    expect(schema.safeParse(body('Запуск 🚀'))).toMatchObject({
      success: true,
      data: body('Запуск 🚀'),
    });
  });
});

describe('password fields', () => {
  it('are not checked for storable characters', () => {
    const password = 'pass\u0000word\ud800';
    expect(signUpRequestSchema.safeParse({ ...account, name: 'Анна', password }).success).toBe(
      true,
    );
    expect(signInRequestSchema.safeParse({ email: account.email, password }).success).toBe(true);
    expect(resetPasswordRequestSchema.safeParse({ newPassword: password }).success).toBe(true);
    expect(
      changePasswordRequestSchema.safeParse({ currentPassword: password, newPassword: password })
        .success,
    ).toBe(true);
    expect(deleteAccountRequestSchema.safeParse({ password }).success).toBe(true);
  });
});

const docWith = (...content: unknown[]) => ({ type: 'doc', content });
const paragraph = (...content: unknown[]) => docWith({ type: 'paragraph', content });

// One row per string of a document: the document with the value put into that string.
const sharedStrings = [
  ['paragraph text', (value: string) => paragraph({ type: 'text', text: value })],
  [
    'code block text',
    (value: string) => docWith({ type: 'codeBlock', content: [{ type: 'text', text: value }] }),
  ],
  [
    'code block language',
    (value: string) =>
      docWith({
        type: 'codeBlock',
        attrs: { language: value },
        content: [{ type: 'text', text: 'x' }],
      }),
  ],
  [
    'link address',
    (value: string) =>
      paragraph({
        type: 'text',
        text: 'x',
        marks: [{ type: 'link', attrs: { href: `https://example.com/${value}` } }],
      }),
  ],
  [
    'ordered list type',
    // A comment needs some text, so the list comes after a paragraph.
    (value: string) =>
      docWith(
        { type: 'paragraph', content: [{ type: 'text', text: 'x' }] },
        { type: 'orderedList', attrs: { type: value } },
      ),
  ],
] as const;

const commentStrings = [
  ...sharedStrings,
  [
    'mention label',
    (value: string) =>
      paragraph({
        type: 'mention',
        attrs: { id: '0b7a4d3e-6f1c-4a58-9d2e-1c5b8f3a7e90', label: value },
      }),
  ],
] as const;

const badValues = ['a\u0000b', 'ab\u0000', 'a\ud800b', 'a\udc00b'];

describe.each(sharedStrings)('description %s', (_string, doc) => {
  const parse = (value: string) => updateIssueRequestSchema.safeParse({ description: doc(value) });

  it.each(badValues)('rejects %j', (value) => {
    expect(parse(value).success).toBe(false);
  });

  it('accepts a whole emoji', () => {
    expect(parse('a🚀b').success).toBe(true);
  });
});

describe.each(commentStrings)('comment %s', (_string, doc) => {
  const parse = (value: string) => [
    createCommentRequestSchema.safeParse({ body: doc(value) }).success,
    updateCommentRequestSchema.safeParse({ body: doc(value) }).success,
  ];

  it.each(badValues)('rejects %j', (value) => {
    expect(parse(value)).toEqual([false, false]);
  });

  it('accepts a whole emoji', () => {
    expect(parse('a🚀b')).toEqual([true, true]);
  });
});

describe('search text', () => {
  it.each(badValues)('rejects %j', (q) => {
    expect(issueSearchQuerySchema.safeParse({ q }).success).toBe(false);
  });

  it('keeps a whole emoji', () => {
    const parsed = issueSearchQuerySchema.safeParse({ q: 'Запуск 🚀' });
    expect(parsed.success && parsed.data.q).toBe('Запуск 🚀');
  });
});
