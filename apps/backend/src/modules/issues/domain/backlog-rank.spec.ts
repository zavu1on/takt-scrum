import { describe, expect, it } from 'vitest';
import { BacklogRank } from './backlog-rank.js';
import { InvalidBacklogRankError } from './issues.errors.js';

describe('BacklogRank', () => {
  it('starts the backlog at i00000', () => {
    expect(BacklogRank.first().toString()).toBe('i00000');
  });

  it('gives a rank after another one with a step of 36^3', () => {
    expect(BacklogRank.after(BacklogRank.first()).toString()).toBe('i01000');
    expect(
      BacklogRank.after(BacklogRank.of('i00000')).compareTo(BacklogRank.first()),
    ).toBeGreaterThan(0);
  });

  it('keeps a chain of one hundred ranks strictly ascending by character code', () => {
    let rank = BacklogRank.first();
    for (let i = 0; i < 100; i += 1) {
      const next = BacklogRank.after(rank);
      expect(next.compareTo(rank)).toBeGreaterThan(0);
      expect(next.toString() > rank.toString()).toBe(true);
      rank = next;
    }
  });

  it('grows by appending i when the six characters would overflow', () => {
    const last = BacklogRank.of('zzzzzz');
    const next = BacklogRank.after(last);
    expect(next.toString()).toBe('zzzzzzi');
    expect(next.compareTo(last)).toBeGreaterThan(0);
    expect(BacklogRank.after(next).toString()).toBe('zzzzzzii');
  });

  it('compares ranks by character code, not by length alone', () => {
    expect(BacklogRank.of('a').compareTo(BacklogRank.of('b'))).toBeLessThan(0);
    expect(BacklogRank.of('a').compareTo(BacklogRank.of('ai'))).toBeLessThan(0);
    expect(BacklogRank.of('b').compareTo(BacklogRank.of('b'))).toBe(0);
  });

  it('rejects characters outside 0-9a-z and an empty rank', () => {
    expect(() => BacklogRank.of('i0A000')).toThrow(InvalidBacklogRankError);
    expect(() => BacklogRank.of('i0 000')).toThrow(InvalidBacklogRankError);
    expect(() => BacklogRank.of('')).toThrow(InvalidBacklogRankError);
  });
});
