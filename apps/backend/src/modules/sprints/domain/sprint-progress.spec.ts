import { describe, expect, it } from 'vitest';
import { SprintProgress } from './sprint-progress.js';

describe('SprintProgress', () => {
  it('counts done issues and story points, and an issue without an estimate adds no points', () => {
    const progress = SprintProgress.of([
      { storyPoints: 5, done: true },
      { storyPoints: 3, done: false },
      { storyPoints: null, done: false },
    ]);

    expect(progress).toMatchObject({
      issues: 3,
      doneIssues: 1,
      points: 8,
      donePoints: 5,
      unestimatedIssues: 1,
    });
  });

  it('shows zero in every number for a sprint without issues', () => {
    expect(SprintProgress.of([])).toMatchObject({
      issues: 0,
      doneIssues: 0,
      points: 0,
      donePoints: 0,
      unestimatedIssues: 0,
    });
  });
});
