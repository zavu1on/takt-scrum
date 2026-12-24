import { describe, expect, it } from 'vitest';
import { SprintCommitment } from './sprint-commitment.js';

const at = new Date('2027-01-04T09:00:00.000Z');

describe('SprintCommitment', () => {
  it('sums the story points of the issues', () => {
    const commitment = SprintCommitment.snapshot(
      [
        { issueId: 'a', storyPoints: 5 },
        { issueId: 'b', storyPoints: 3 },
      ],
      at,
    );
    expect(commitment.points).toBe(8);
  });

  it('counts an issue without an estimate as 0 points but records no estimate for it', () => {
    const commitment = SprintCommitment.snapshot(
      [
        { issueId: 'a', storyPoints: 5 },
        { issueId: 'b', storyPoints: null },
      ],
      at,
    );
    expect(commitment.points).toBe(5);
    expect(commitment.entries[1]?.pointsAtAdd).toBeNull();
  });

  it('records each issue as committed with its estimate and the start time', () => {
    const commitment = SprintCommitment.snapshot([{ issueId: 'a', storyPoints: 5 }], at);
    expect(commitment.entries).toEqual([
      { issueId: 'a', pointsAtAdd: 5, addedAt: at, committed: true },
    ]);
  });
});
