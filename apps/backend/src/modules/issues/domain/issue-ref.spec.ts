import { describe, expect, it } from 'vitest';
import { IssueRef, IssueRefById, IssueRefByNumber, IssueRefKind } from './issue-ref.js';
import { IssueNotFoundError } from './issues.errors.js';

const UUID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('IssueRef', () => {
  it('reads a UUID as the id of an issue', () => {
    const ref = IssueRef.parse(UUID, 'TKT');
    expect(ref).toBeInstanceOf(IssueRefById);
    expect(ref.kind).toBe(IssueRefKind.ById);
    expect((ref as IssueRefById).id).toBe(UUID);
  });

  it('reads the key TKT-1 as the number 1', () => {
    const ref = IssueRef.parse('TKT-1', 'TKT');
    expect(ref).toBeInstanceOf(IssueRefByNumber);
    expect(ref.kind).toBe(IssueRefKind.ByNumber);
    expect((ref as IssueRefByNumber).number).toBe(1);
  });

  it('compares the prefix with the project key without case', () => {
    expect((IssueRef.parse('tkt-1', 'TKT') as IssueRefByNumber).number).toBe(1);
  });

  it('accepts the largest number that fits the database column', () => {
    expect((IssueRef.parse('TKT-2147483647', 'TKT') as IssueRefByNumber).number).toBe(2147483647);
  });

  it.each(['WEB-1', 'TKT-0', 'TKT-', 'hello', '', 'TKT-2147483648', 'TKT-99999999999'])(
    'does not find an issue for "%s"',
    (raw) => {
      expect(() => IssueRef.parse(raw, 'TKT')).toThrow(IssueNotFoundError);
    },
  );
});
