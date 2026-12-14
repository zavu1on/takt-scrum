import { describe, expect, it } from 'vitest';
import { IssueRef } from './issue-ref.js';
import { IssueNotFoundError } from './issues.errors.js';

const UUID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('IssueRef', () => {
  it('reads a UUID as the id of an issue', () => {
    expect(IssueRef.parse(UUID, 'TKT')).toEqual({ id: UUID });
  });

  it('reads the key TKT-1 as the number 1', () => {
    expect(IssueRef.parse('TKT-1', 'TKT')).toEqual({ number: 1 });
  });

  it('compares the prefix with the project key without case', () => {
    expect(IssueRef.parse('tkt-1', 'TKT')).toEqual({ number: 1 });
  });

  it.each(['WEB-1', 'TKT-0', 'TKT-', 'hello', ''])('does not find an issue for "%s"', (raw) => {
    expect(() => IssueRef.parse(raw, 'TKT')).toThrow(IssueNotFoundError);
  });
});
