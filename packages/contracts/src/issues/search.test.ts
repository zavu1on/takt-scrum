import { describe, expect, it } from 'vitest';
import { issueSearchQuerySchema, issueSearchResponseSchema } from './search.js';

const result = (n: number) => ({
  id: '0b0e2f0e-5f43-4d0a-9d0b-6f1f4f0a0a01',
  key: `TKT-${n}`,
  type: 'task',
  title: 'Вход',
  project: { key: 'TKT', name: 'Takt' },
});

describe('issueSearchQuerySchema', () => {
  it('trims the text', () => {
    const parsed = issueSearchQuerySchema.safeParse({ q: ' вход ' });
    expect(parsed.success && parsed.data.q).toBe('вход');
  });

  it('rejects whitespace-only text', () => {
    expect(issueSearchQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
  });

  it('accepts 255 characters and rejects 256', () => {
    expect(issueSearchQuerySchema.safeParse({ q: 'a'.repeat(255) }).success).toBe(true);
    expect(issueSearchQuerySchema.safeParse({ q: 'a'.repeat(256) }).success).toBe(false);
  });
});

describe('issueSearchResponseSchema', () => {
  it('accepts results with project', () => {
    const second = { ...result(1), key: 'WEB-1', project: { key: 'WEB', name: 'Сайт' } };
    expect(issueSearchResponseSchema.safeParse([result(1), second]).success).toBe(true);
  });

  it('rejects a result without project', () => {
    const { project: _project, ...noProject } = result(1);
    expect(issueSearchResponseSchema.safeParse([noProject]).success).toBe(false);
  });

  it('rejects 21 items and accepts 20', () => {
    expect(
      issueSearchResponseSchema.safeParse(Array.from({ length: 20 }, (_, i) => result(i))).success,
    ).toBe(true);
    expect(
      issueSearchResponseSchema.safeParse(Array.from({ length: 21 }, (_, i) => result(i))).success,
    ).toBe(false);
  });
});
