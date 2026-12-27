import { InvalidLinkedIssuesError } from './check-ins.errors.js';

// Same number as CHECK_IN_LINKED_ISSUES_MAX in @takt/contracts.
const ISSUES_MAX = 10;

/** The issues that a check-in names as blocked: up to 10 different ones, in the chosen order. */
export class LinkedIssues {
  private constructor(readonly ids: readonly string[]) {}

  /** @throws InvalidLinkedIssuesError when there are more than 10 issues, or one comes twice */
  static of(ids: readonly string[]): LinkedIssues {
    if (ids.length > ISSUES_MAX || new Set(ids).size !== ids.length) {
      throw new InvalidLinkedIssuesError('A check-in names up to 10 different issues');
    }
    return new LinkedIssues([...ids]);
  }

  static none(): LinkedIssues {
    return new LinkedIssues([]);
  }

  /** Wraps a stored list without checks. */
  static restore(ids: readonly string[]): LinkedIssues {
    return new LinkedIssues([...ids]);
  }

  get isEmpty(): boolean {
    return this.ids.length === 0;
  }
}
