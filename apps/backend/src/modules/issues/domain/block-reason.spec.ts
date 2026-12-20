import { describe, expect, it } from 'vitest';
import { BlockReason } from './block-reason.js';
import { InvalidBlockReasonError } from './issues.errors.js';

describe('BlockReason', () => {
  it('keeps a reason without the spaces at its edges', () => {
    expect(BlockReason.of('  Ждём доступ к API  ').value).toBe('Ждём доступ к API');
  });

  it('rejects an empty reason', () => {
    expect(() => BlockReason.of('')).toThrow(InvalidBlockReasonError);
  });

  it('rejects a reason of spaces only', () => {
    expect(() => BlockReason.of('   \n ')).toThrow(InvalidBlockReasonError);
  });

  it('accepts a reason of 500 characters', () => {
    expect(BlockReason.of('a'.repeat(500)).value).toHaveLength(500);
  });

  it('rejects a reason of 501 characters', () => {
    expect(() => BlockReason.of('a'.repeat(501))).toThrow(InvalidBlockReasonError);
  });
});
