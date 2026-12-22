import { describe, expect, it } from 'vitest';
import { emptyIssueFilter, NONE, type IssueFilter } from './issue-filter';
import { isOnlyMine, toggleOnlyMine } from './only-mine';

const chosen = (...assigneeIds: string[]): IssueFilter => ({ ...emptyIssueFilter(), assigneeIds });

describe('«Только мои»', () => {
  it('leaves only the current user among the assignees when turned on', () => {
    const next = toggleOnlyMine({ ...chosen('vera', NONE), types: ['bug'] }, 'anna');
    expect(next.assigneeIds).toEqual(['anna']);
    expect(next.types).toEqual(['bug']);
    expect(isOnlyMine(next, 'anna')).toBe(true);
  });

  it('removes the chosen assignees when turned off', () => {
    expect(toggleOnlyMine(chosen('anna'), 'anna').assigneeIds).toEqual([]);
  });

  it('is not pressed when another assignee is chosen too', () => {
    expect(isOnlyMine(chosen('anna', 'vera'), 'anna')).toBe(false);
  });

  it('is not pressed for a colleague who opens the address of the sender', () => {
    expect(isOnlyMine(chosen('anna'), 'vera')).toBe(false);
  });
});
