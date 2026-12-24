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
  describe('between', () => {
    it('gives the first rank when there are no neighbours', () => {
      expect(BacklogRank.between(null, null).toString()).toBe(BacklogRank.first().toString());
    });

    it('gives the rank after the lower neighbour when there is no upper neighbour', () => {
      const lower = BacklogRank.of('i01000');
      expect(BacklogRank.between(lower, null).toString()).toBe(BacklogRank.after(lower).toString());
    });

    it.each([
      [null, 'i00000'],
      ['i00000', 'i01000'],
      ['i00000', 'i00001'],
      ['az', 'b'],
    ])('gives a rank strictly between %s and %s', (lower, upper) => {
      const low = lower === null ? null : BacklogRank.of(lower);
      const high = BacklogRank.of(upper);
      const rank = BacklogRank.between(low, high);
      expect(low === null || rank.compareTo(low) > 0).toBe(true);
      expect(rank.compareTo(high)).toBeLessThan(0);
      expect(rank.toString().endsWith('0')).toBe(false);
    });

    it('rejects equal and reversed neighbours', () => {
      const a = BacklogRank.of('i00000');
      const b = BacklogRank.of('i01000');
      expect(() => BacklogRank.between(a, a)).toThrow(InvalidBacklogRankError);
      expect(() => BacklogRank.between(b, a)).toThrow(InvalidBacklogRankError);
    });

    it('keeps fifty inserts after the same lower neighbour distinct and in order', () => {
      const lower = BacklogRank.of('i00000');
      const neighbour = BacklogRank.of('i01000');
      const ranks: BacklogRank[] = [];
      let upper = neighbour;
      for (let i = 0; i < 50; i += 1) {
        const rank = BacklogRank.between(lower, upper);
        expect(rank.compareTo(lower)).toBeGreaterThan(0);
        expect(rank.compareTo(upper)).toBeLessThan(0);
        expect(rank.toString().endsWith('0')).toBe(false);
        ranks.push(rank);
        upper = rank;
      }
      expect(new Set(ranks.map(String)).size).toBe(50);
      for (let i = 1; i < ranks.length; i += 1) {
        expect(ranks[i]!.compareTo(ranks[i - 1]!)).toBeLessThan(0);
      }
      expect(ranks[0]!.compareTo(neighbour)).toBeLessThan(0);
    });
  });

  describe('before', () => {
    /** Checks that the ranks ascend strictly and stay below the upper bound. */
    const expectAscendingBelow = (ranks: BacklogRank[], upper: BacklogRank) => {
      for (let i = 1; i < ranks.length; i += 1) {
        expect(ranks[i]!.compareTo(ranks[i - 1]!)).toBeGreaterThan(0);
      }
      expect(ranks.at(-1)!.compareTo(upper)).toBeLessThan(0);
    };

    it.each([1, 2, 50])('gives %i ascending ranks below the upper rank', (count) => {
      const upper = BacklogRank.first();
      const ranks = BacklogRank.before(upper, count);
      expect(ranks).toHaveLength(count);
      expectAscendingBelow(ranks, upper);
    });

    it('keeps the ranks of 50 issues short', () => {
      const ranks = BacklogRank.before(BacklogRank.first(), 50);
      expect(Math.max(...ranks.map((rank) => rank.toString().length))).toBeLessThanOrEqual(3);
    });

    it('gives ascending ranks when no rank is taken yet', () => {
      const ranks = BacklogRank.before(null, 3);
      expect(ranks).toHaveLength(3);
      expectAscendingBelow(ranks, BacklogRank.of('zzzzzz'));
    });
  });
});
