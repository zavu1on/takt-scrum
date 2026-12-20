import { describe, expect, it } from 'vitest';
import { IssueLabels } from './issue-labels.js';
import { InvalidIssueLabelsError } from './issues.errors.js';

describe('IssueLabels', () => {
  it('drops repeated labels and keeps the first order', () => {
    expect(IssueLabels.of(['a', 'b', 'a']).ids).toEqual(['a', 'b']);
  });

  it('accepts 10 labels', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `label-${i}`);
    expect(IssueLabels.of(ids).ids).toHaveLength(10);
  });

  it('rejects 11 labels', () => {
    const ids = Array.from({ length: 11 }, (_, i) => `label-${i}`);
    expect(() => IssueLabels.of(ids)).toThrow(InvalidIssueLabelsError);
  });

  it('counts a label once when it repeats', () => {
    const ids = Array.from({ length: 11 }, () => 'same');
    expect(IssueLabels.of(ids).ids).toEqual(['same']);
  });

  it('can be empty', () => {
    expect(IssueLabels.empty().ids).toEqual([]);
  });
});
