import { describe, expect, it } from 'vitest';
import { InvalidSprintNameError } from './sprints.errors.js';
import { SprintName } from './sprint-name.js';

describe('SprintName', () => {
  it('trims spaces around the name', () => {
    expect(SprintName.of('  Спринт 1  ').value).toBe('Спринт 1');
  });

  it('rejects a name of spaces only', () => {
    expect(() => SprintName.of('   ')).toThrow(InvalidSprintNameError);
  });

  it('accepts a name of 64 characters', () => {
    expect(SprintName.of('a'.repeat(64)).value).toHaveLength(64);
  });

  it('rejects a name longer than 64 characters', () => {
    expect(() => SprintName.of('a'.repeat(65))).toThrow(InvalidSprintNameError);
  });
});
