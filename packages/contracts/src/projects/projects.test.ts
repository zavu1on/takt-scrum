import { describe, expect, it } from 'vitest';
import { createProjectRequestSchema, projectKeyFromName, projectKeySchema } from './projects.js';

describe('projectKeySchema', () => {
  it.each(['TK', 'TAKTWB'])('accepts %s', (value) => {
    expect(projectKeySchema.safeParse(value).success).toBe(true);
  });

  it.each(['T', 'TAKTWEB', 'tkt', 'TK1', 'TK-T', 'ТКТ'])('rejects %s', (value) => {
    expect(projectKeySchema.safeParse(value).success).toBe(false);
  });
});

describe('projectKeyFromName', () => {
  it.each([
    ['Takt', 'TKT'],
    ['Takt Web App', 'TWA'],
    ['Мобильное приложение', 'MP'],
    ['Ai', 'AI'],
    ['2026', 'PRJ'],
    ['А', 'PRJ'],
  ])('turns %s into %s', (name, key) => {
    expect(projectKeyFromName(name)).toBe(key);
  });
});

describe('createProjectRequestSchema', () => {
  const valid = { name: 'Takt', key: 'TKT' };

  it('accepts a request without description and sprint length', () => {
    expect(createProjectRequestSchema.safeParse(valid).success).toBe(true);
  });

  it('trims the name', () => {
    const result = createProjectRequestSchema.safeParse({ ...valid, name: '  Takt  ' });
    expect(result.data?.name).toBe('Takt');
  });

  it.each(['T', 'a'.repeat(65), '   '])('rejects name %j', (name) => {
    expect(createProjectRequestSchema.safeParse({ ...valid, name }).success).toBe(false);
  });

  it('rejects sprint length 10', () => {
    expect(createProjectRequestSchema.safeParse({ ...valid, defaultSprintDays: 10 }).success).toBe(
      false,
    );
  });

  it.each([7, 14, 21, 28])('accepts sprint length %i', (defaultSprintDays) => {
    expect(createProjectRequestSchema.safeParse({ ...valid, defaultSprintDays }).success).toBe(
      true,
    );
  });

  it('rejects a description of 2001 characters', () => {
    expect(
      createProjectRequestSchema.safeParse({ ...valid, description: 'a'.repeat(2001) }).success,
    ).toBe(false);
  });

  it('accepts a description of 2000 characters', () => {
    expect(
      createProjectRequestSchema.safeParse({ ...valid, description: 'a'.repeat(2000) }).success,
    ).toBe(true);
  });

  it('rejects an extra field', () => {
    expect(createProjectRequestSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });
});
