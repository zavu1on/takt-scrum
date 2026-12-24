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

  /**
   * @returns a rank strictly between `lower` and `upper`; `null` means "no neighbour on this side"
   * @throws InvalidBacklogRankError when lower >= upper
   */
  static between(lower: BacklogRank | null, upper: BacklogRank | null): BacklogRank {
    if (upper === null) return lower === null ? BacklogRank.first() : BacklogRank.after(lower);
    if (lower !== null && lower.compareTo(upper) >= 0) {
      throw new InvalidBacklogRankError('The lower rank must be less than the upper rank');
    }
    return new BacklogRank(shortestBetween(lower?.value ?? null, upper.value));
  }

  /**
   * Gives ranks for a group of issues that goes right above `upper`. The interval is halved again
   * and again, so the ranks grow slowly. Adding the issues one by one at the top would not do that.
   * @param upper the least taken rank; `null` means that no rank is taken
   * @returns `count` ascending ranks, all less than `upper`
   */
  static before(upper: BacklogRank | null, count: number): BacklogRank[] {
    return ranksBetween(null, upper, count);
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

/** The middle rank goes first, then each half is filled between it and its neighbour. */
function ranksBetween(
  lower: BacklogRank | null,
  upper: BacklogRank | null,
  count: number,
): BacklogRank[] {
  if (count === 0) return [];
  const middle = BacklogRank.between(lower, upper);
  const below = Math.floor((count - 1) / 2);
  return [
    ...ranksBetween(lower, middle, below),
    middle,
    ...ranksBetween(middle, upper, count - 1 - below),
  ];
}

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

/**
 * Builds the rank one character at a time while it still touches a neighbour. At each position it
 * ends with the middle character between the two bounds when there is room, so repeated inserts
 * into one place grow the rank slowly. The last character is never `0`, so no rank equals another
 * rank with zeros appended.
 */
function shortestBetween(lower: string | null, upper: string): string {
  let result = '';
  let touchesLower = lower !== null;
  let touchesUpper = true;
  for (let i = 0; ; i += 1) {
    // `low` is -1 when every character is allowed, so the first free choice starts at 1.
    const low = touchesLower && i < lower!.length ? DIGITS.indexOf(lower![i]!) : -1;
    if (touchesUpper && i >= upper.length) {
      throw new InvalidBacklogRankError('There is no rank between the neighbours');
    }
    const high = touchesUpper ? DIGITS.indexOf(upper[i]!) : BASE;
    const floor = Math.max(low, 0);
    if (high - floor > 1) {
      return result + DIGITS[Math.floor((floor + high) / 2)];
    }
    if (low >= 0 && low === high) {
      result += DIGITS[low];
    } else if (low >= 0) {
      // Follow the lower neighbour: the upper one no longer limits the next characters.
      result += DIGITS[low];
      touchesUpper = false;
    } else if (high >= 1) {
      result += '0';
      touchesLower = false;
      touchesUpper = false;
    } else {
      result += '0';
      touchesLower = false;
    }
  }
}
