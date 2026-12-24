import { describe, expect, it } from 'vitest';
import { CheckInText } from './check-in-text.js';
import { InvalidCheckInTextError } from './check-ins.errors.js';

describe('CheckInText', () => {
  it('drops the spaces around the answer', () => {
    expect(CheckInText.create('  Починил сборку\n').value).toBe('Починил сборку');
  });

  it('accepts an answer of exactly 2000 characters', () => {
    expect(CheckInText.create('а'.repeat(2000)).value).toHaveLength(2000);
  });

  it.each([
    ['empty', ''],
    ['made of spaces only', '   '],
    ['2001 characters long', 'а'.repeat(2001)],
  ])('rejects an answer that is %s', (_case, raw) => {
    expect(() => CheckInText.create(raw)).toThrow(InvalidCheckInTextError);
  });
});
