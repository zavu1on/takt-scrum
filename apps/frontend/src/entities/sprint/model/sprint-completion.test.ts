import { makeBoardIssue, makeSprint } from '@/test/issues';
import { completionPercent, sprintCompletionSummary } from './sprint-completion';

describe('completionPercent', () => {
  it('rounds 5 of 8 to 63', () => {
    expect(completionPercent(5, 8)).toBe(63);
  });
});

describe('completionPercent limits', () => {
  it('may be above 100', () => {
    expect(completionPercent(8, 5)).toBe(160);
  });

  it('is null for a commitment of 0', () => {
    expect(completionPercent(0, 0)).toBeNull();
  });
});

describe('sprintCompletionSummary', () => {
  const sprint = makeSprint({ status: 'active', committedPoints: 8 });

  it('counts the points of done issues, where an issue without an estimate adds 0', () => {
    const summary = sprintCompletionSummary({
      sprint,
      issues: [
        makeBoardIssue({ status: 'done', storyPoints: 5 }),
        makeBoardIssue({ status: 'done', storyPoints: null }),
        makeBoardIssue({ status: 'review', storyPoints: 3 }),
      ],
    });
    expect(summary.committed).toBe(8);
    expect(summary.completed).toBe(5);
  });

  it('lists the issues of every status but Done in the order of the board', () => {
    const summary = sprintCompletionSummary({
      sprint,
      issues: [
        makeBoardIssue({ key: 'TKT-4', status: 'review' }),
        makeBoardIssue({ key: 'TKT-1', status: 'done' }),
        makeBoardIssue({ key: 'TKT-3', status: 'backlog' }),
        makeBoardIssue({ key: 'TKT-2', status: 'in_progress' }),
        makeBoardIssue({ key: 'TKT-5', status: 'todo' }),
      ],
    });
    expect(summary.openIssues.map((issue) => issue.key)).toEqual([
      'TKT-4',
      'TKT-3',
      'TKT-2',
      'TKT-5',
    ]);
  });
});
