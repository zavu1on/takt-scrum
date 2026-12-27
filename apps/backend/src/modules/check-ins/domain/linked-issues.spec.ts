import { describe, expect, it } from 'vitest';
import { InvalidLinkedIssuesError } from './check-ins.errors.js';
import { LinkedIssues } from './linked-issues.js';

const ids = (count: number) => Array.from({ length: count }, (_, index) => `issue-${index}`);

describe('LinkedIssues', () => {
  it('keeps the issues in the order of the choice', () => {
    expect(LinkedIssues.of(['issue-2', 'issue-1']).ids).toEqual(['issue-2', 'issue-1']);
  });

  it('takes up to 10 issues', () => {
    expect(LinkedIssues.of(ids(10)).ids).toHaveLength(10);
  });

  it('does not take 11 issues', () => {
    expect(() => LinkedIssues.of(ids(11))).toThrow(InvalidLinkedIssuesError);
  });

  it('does not take one issue twice', () => {
    expect(() => LinkedIssues.of(['issue-1', 'issue-1'])).toThrow(InvalidLinkedIssuesError);
  });

  it('is empty when no issue is chosen', () => {
    expect(LinkedIssues.none().isEmpty).toBe(true);
    expect(LinkedIssues.of(['issue-1']).isEmpty).toBe(false);
  });
});
