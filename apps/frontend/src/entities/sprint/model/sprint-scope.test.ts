import { makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { sprintScopeSummary } from './sprint-scope';

const active = (committedPoints: number | null) =>
  makeSprint({ status: 'active', committedPoints });

describe('sprintScopeSummary', () => {
  it('has no delta when the scope equals the commitment', () => {
    const section = makeSprintSection(active(8), [
      makeIssue({ key: 'TKT-1', storyPoints: 5 }),
      makeIssue({ key: 'TKT-2', storyPoints: 3 }),
    ]);
    expect(sprintScopeSummary(section)).toEqual({ committed: 8, current: 8, delta: 0 });
  });

  it('shows growth when an issue is added', () => {
    const section = makeSprintSection(active(8), [
      makeIssue({ key: 'TKT-1', storyPoints: 5 }),
      makeIssue({ key: 'TKT-2', storyPoints: 3 }),
      makeIssue({ key: 'TKT-3', storyPoints: 3 }),
    ]);
    expect(sprintScopeSummary(section)).toEqual({ committed: 8, current: 11, delta: 3 });
  });

  it('shows shrinkage and counts an issue without an estimate as 0', () => {
    const section = makeSprintSection(active(8), [
      makeIssue({ key: 'TKT-1', storyPoints: 5 }),
      makeIssue({ key: 'TKT-2', storyPoints: null }),
    ]);
    expect(sprintScopeSummary(section)).toEqual({ committed: 8, current: 5, delta: -3 });
  });

  it('reads a null commitment as 0', () => {
    const section = makeSprintSection(active(null), [makeIssue({ key: 'TKT-1', storyPoints: 2 })]);
    expect(sprintScopeSummary(section)).toEqual({ committed: 0, current: 2, delta: 2 });
  });
});
