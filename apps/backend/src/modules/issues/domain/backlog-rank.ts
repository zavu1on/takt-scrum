import { InvalidBacklogRankError } from './issues.errors.js';

const ALPHABET = /^[0-9a-z]+$/;
const BASE = 36;
const WIDTH = 6;
const STEP = BASE ** 3;
const LIMIT = BASE ** WIDTH;
const OVERFLOW_CHAR = 'i';

/**
 * Position of an issue in the backlog. A rank is a string of 0-9a-z that is compared by
 * character code, so the database must sort it with COLLATE "C".
 */
export class BacklogRank {
  private constructor(private readonly value: string) {}

  /** The rank of the first issue of an empty backlog. */
  static first(): BacklogRank {
    return new BacklogRank('i00000');
  }

  /**
   * Gives a rank strictly greater than `rank`. The step leaves room for ranks between neighbours.
   * Near the end of six characters the rank grows by one character instead.
   */
  static after(rank: BacklogRank): BacklogRank {
    const head = rank.value.slice(0, WIDTH).padEnd(WIDTH, '0');
    const next = Number.parseInt(head, BASE) + STEP;
    if (next < LIMIT) {
      return new BacklogRank(next.toString(BASE).padStart(WIDTH, '0'));
    }
    return new BacklogRank(rank.value + OVERFLOW_CHAR);
  }

  /** @throws InvalidBacklogRankError when the value has characters outside 0-9a-z or is empty */
  static of(value: string): BacklogRank {
    if (!ALPHABET.test(value)) {
      throw new InvalidBacklogRankError('Backlog rank must consist of characters 0-9 and a-z');
    }
    return new BacklogRank(value);
  }

  /** @returns a negative number, zero or a positive number, comparing by character code */
  compareTo(other: BacklogRank): number {
    if (this.value === other.value) return 0;
    return this.value < other.value ? -1 : 1;
  }

  toString(): string {
    return this.value;
  }
}
