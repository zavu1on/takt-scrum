import { makeIssue } from '@/test/issues';
import { sectionTotals } from './section-totals';

describe('sectionTotals', () => {
  it('counts all issues and sums only the present estimates', () => {
    const issues = [
      makeIssue({ type: 'bug', storyPoints: 3 }),
      makeIssue({ type: 'story', storyPoints: 5 }),
      makeIssue({ type: 'task', storyPoints: null }),
      makeIssue({ type: 'epic', storyPoints: null }),
    ];
    expect(sectionTotals(issues)).toEqual({ count: 4, storyPoints: 8 });
  });

  it('returns zeros for an empty list', () => {
    expect(sectionTotals([])).toEqual({ count: 0, storyPoints: 0 });
  });
});
