import { InvalidIssueLabelsError } from './issues.errors.js';

const LABELS_MAX = 10;

/** Set of labels of an issue: ids without repeats, at most 10. */
export class IssueLabels {
  private constructor(readonly ids: readonly string[]) {}

  static empty(): IssueLabels {
    return new IssueLabels([]);
  }

  /** @throws InvalidIssueLabelsError when more than 10 different labels remain after removing repeats */
  static of(ids: readonly string[]): IssueLabels {
    const unique = [...new Set(ids)];
    if (unique.length > LABELS_MAX) {
      throw new InvalidIssueLabelsError('An issue has at most 10 labels');
    }
    return new IssueLabels(unique);
  }

  /** Wraps stored label ids without checks. */
  static restore(ids: readonly string[]): IssueLabels {
    return new IssueLabels(ids);
  }
}
