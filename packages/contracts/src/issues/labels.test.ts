import { describe, expect, it } from 'vitest';
import {
  LABEL_COLORS,
  createLabelRequestSchema,
  labelSchema,
  labelsResponseSchema,
} from './labels.js';

const labelId = '3f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c';

describe('createLabelRequestSchema', () => {
  it('trims the name', () => {
    const result = createLabelRequestSchema.safeParse({ name: '  backend  ' });
    expect(result.success && result.data).toEqual({ name: 'backend' });
  });

  it('accepts a name of 30 characters', () => {
    expect(createLabelRequestSchema.safeParse({ name: 'a'.repeat(30) }).success).toBe(true);
  });

  it('rejects a name of spaces', () => {
    expect(createLabelRequestSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('rejects a name of 31 characters', () => {
    expect(createLabelRequestSchema.safeParse({ name: 'a'.repeat(31) }).success).toBe(false);
  });

  it('rejects a missing name', () => {
    expect(createLabelRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an extra field such as color', () => {
    expect(createLabelRequestSchema.safeParse({ name: 'x', color: 'red' }).success).toBe(false);
  });
});

describe('labelSchema', () => {
  it('accepts a label with a palette color', () => {
    expect(labelSchema.safeParse({ id: labelId, name: 'backend', color: 'violet' }).success).toBe(
      true,
    );
  });

  it('rejects a color outside the palette', () => {
    expect(labelSchema.safeParse({ id: labelId, name: 'backend', color: 'orange' }).success).toBe(
      false,
    );
  });

  it('rejects a non-uuid id', () => {
    expect(labelSchema.safeParse({ id: 'x', name: 'backend', color: 'red' }).success).toBe(false);
  });

  it('lists the eight palette colors starting with violet', () => {
    expect(LABEL_COLORS).toEqual([
      'violet',
      'green',
      'blue',
      'amber',
      'red',
      'teal',
      'pink',
      'slate',
    ]);
  });
});

describe('labelsResponseSchema', () => {
  it('accepts a list of labels', () => {
    const body = [{ id: labelId, name: 'backend', color: 'teal' }];
    expect(labelsResponseSchema.safeParse(body).success).toBe(true);
  });
});
