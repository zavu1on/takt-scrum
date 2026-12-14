import { InvalidAcceptanceCriteriaError } from './issues.errors.js';

const TEXT_MAX = 500;
const ITEMS_MAX = 50;

export interface AcceptanceCriterion {
  text: string;
  done: boolean;
}

/** Ordered checklist of acceptance criteria of an issue. The order is the order of the array. */
export class AcceptanceCriteria {
  private constructor(readonly items: readonly AcceptanceCriterion[]) {}

  static empty(): AcceptanceCriteria {
    return new AcceptanceCriteria([]);
  }

  /** @throws InvalidAcceptanceCriteriaError for more than 50 items or a text of 0 or over 500 characters after trimming */
  static of(items: readonly AcceptanceCriterion[]): AcceptanceCriteria {
    if (items.length > ITEMS_MAX) {
      throw new InvalidAcceptanceCriteriaError('An issue has at most 50 acceptance criteria');
    }
    const checked = items.map(({ text, done }) => {
      const trimmed = text.trim();
      if (trimmed.length < 1 || trimmed.length > TEXT_MAX) {
        throw new InvalidAcceptanceCriteriaError('A criterion must be 1 to 500 characters');
      }
      return { text: trimmed, done };
    });
    return new AcceptanceCriteria(checked);
  }

  /** Wraps stored criteria without checks. */
  static restore(items: readonly AcceptanceCriterion[]): AcceptanceCriteria {
    return new AcceptanceCriteria(items);
  }

  /** Two lists are equal when they have the same texts and marks in the same order. */
  equals(other: AcceptanceCriteria): boolean {
    return (
      this.items.length === other.items.length &&
      this.items.every(
        (item, index) =>
          item.text === other.items[index]?.text && item.done === other.items[index]?.done,
      )
    );
  }
}
