import { makeIssue } from '@/test/issues';
import { moveIssue, moveTarget } from './reorder';

const keys = (issues: { key: string }[]) => issues.map(({ key }) => key);

describe('moveIssue', () => {
  const [a, b, c] = [
    makeIssue({ key: 'TKT-1' }),
    makeIssue({ key: 'TKT-2' }),
    makeIssue({ key: 'TKT-3' }),
  ];

  it('puts the issue after the anchor', () => {
    expect(keys(moveIssue([a!, b!, c!], a!.id, b!.id))).toEqual(['TKT-2', 'TKT-1', 'TKT-3']);
  });

  it('moves the issue to the start for a null anchor', () => {
    expect(keys(moveIssue([a!, b!, c!], c!.id, null))).toEqual(['TKT-3', 'TKT-1', 'TKT-2']);
  });

  it('moves the issue to the end after the last one', () => {
    expect(keys(moveIssue([a!, b!, c!], a!.id, c!.id))).toEqual(['TKT-2', 'TKT-3', 'TKT-1']);
  });

  it('does not change the input', () => {
    const input = [a!, b!, c!];
    moveIssue(input, c!.id, null);
    expect(keys(input)).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
  });
});

describe('moveTarget', () => {
  const issues = [
    makeIssue({ key: 'TKT-1' }),
    makeIssue({ key: 'TKT-2' }),
    makeIssue({ key: 'TKT-3' }),
    makeIssue({ key: 'TKT-4' }),
  ];

  it('moves up by one place after the issue two places above', () => {
    expect(moveTarget(issues, 2, 1)).toEqual({
      issueId: issues[2]!.id,
      afterIssueId: issues[0]!.id,
    });
  });

  it('moves to the first place with a null anchor', () => {
    expect(moveTarget(issues, 1, 0)).toEqual({ issueId: issues[1]!.id, afterIssueId: null });
  });

  it('moves down by one place after the next issue', () => {
    expect(moveTarget(issues, 0, 1)).toEqual({
      issueId: issues[0]!.id,
      afterIssueId: issues[1]!.id,
    });
  });

  it('drags across several rows', () => {
    expect(moveTarget(issues, 0, 3)).toEqual({
      issueId: issues[0]!.id,
      afterIssueId: issues[3]!.id,
    });
    expect(moveTarget(issues, 3, 1)).toEqual({
      issueId: issues[3]!.id,
      afterIssueId: issues[0]!.id,
    });
  });

  it('returns null for equal indexes', () => {
    expect(moveTarget(issues, 2, 2)).toBeNull();
  });

  it('returns null for indexes outside the list', () => {
    expect(moveTarget(issues, 0, -1)).toBeNull();
    expect(moveTarget(issues, 3, 4)).toBeNull();
    expect(moveTarget(issues, 4, 0)).toBeNull();
  });
});
