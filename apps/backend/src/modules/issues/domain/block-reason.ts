import { InvalidBlockReasonError } from './issues.errors.js';

const REASON_MAX = 500;

/** Reason why an issue is blocked: trimmed, 1 to 500 characters. */
export class BlockReason {
  private constructor(readonly value: string) {}

  /** @throws InvalidBlockReasonError when the trimmed reason is empty or too long */
  static of(raw: string): BlockReason {
    const value = raw.trim();
    if (value.length < 1 || value.length > REASON_MAX) {
      throw new InvalidBlockReasonError('Block reason must be 1 to 500 characters');
    }
    return new BlockReason(value);
  }

  /** Wraps a stored reason without checks. */
  static restore(value: string): BlockReason {
    return new BlockReason(value);
  }

  equals(other: BlockReason): boolean {
    return this.value === other.value;
  }
}
