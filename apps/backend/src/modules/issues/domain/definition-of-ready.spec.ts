import { describe, expect, it } from 'vitest';
import { type ReadinessFacts, isReadyForSprint } from './definition-of-ready.js';
import { IssueTypes } from './issue-enums.js';

function facts(overrides: Partial<ReadinessFacts> = {}): ReadinessFacts {
  return {
    type: IssueTypes.Task,
    storyPoints: 3,
    hasDescription: true,
    acceptanceCriteriaCount: 1,
    ...overrides,
  };
}

describe('Definition of Ready', () => {
  it('marks an issue with an estimate, a description and one unchecked criterion as ready', () => {
    expect(isReadyForSprint(facts())).toBe(true);
  });

  it('does not mark an issue without an estimate as ready', () => {
    expect(isReadyForSprint(facts({ storyPoints: null }))).toBe(false);
  });

  it('does not mark an issue without a description as ready', () => {
    expect(isReadyForSprint(facts({ hasDescription: false }))).toBe(false);
  });

  it('does not mark an issue without acceptance criteria as ready', () => {
    expect(isReadyForSprint(facts({ acceptanceCriteriaCount: 0 }))).toBe(false);
  });

  it('never marks an epic as ready', () => {
    expect(isReadyForSprint(facts({ type: IssueTypes.Epic, storyPoints: null }))).toBe(false);
    expect(isReadyForSprint(facts({ type: IssueTypes.Epic }))).toBe(false);
  });
});
