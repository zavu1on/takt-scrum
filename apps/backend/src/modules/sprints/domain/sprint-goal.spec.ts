import { describe, expect, it } from 'vitest';
import { SprintGoal } from './sprint-goal.js';
import { InvalidSprintGoalError } from './sprints.errors.js';

describe('SprintGoal', () => {
  it('trims the spaces around the text', () => {
    expect(SprintGoal.create('  Ship the board  ').value).toBe('Ship the board');
  });

  it('rejects an empty goal', () => {
    expect(() => SprintGoal.create('   ')).toThrow(InvalidSprintGoalError);
  });

  it('accepts a goal of 500 characters', () => {
    expect(SprintGoal.create('a'.repeat(500)).value).toHaveLength(500);
  });

  it('rejects a goal of 501 characters', () => {
    expect(() => SprintGoal.create('a'.repeat(501))).toThrow(InvalidSprintGoalError);
  });
});
