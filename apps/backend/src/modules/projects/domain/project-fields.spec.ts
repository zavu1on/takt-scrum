import { describe, expect, it } from 'vitest';
import { ProjectDescription } from './project-description.js';
import { ProjectName } from './project-name.js';
import { SprintLength } from './sprint-length.js';
import {
  InvalidProjectDescriptionError,
  InvalidProjectNameError,
  InvalidSprintLengthError,
} from './projects.errors.js';

describe('ProjectName', () => {
  it('trims spaces around the name', () => {
    expect(ProjectName.create('  Takt  ').value).toBe('Takt');
  });

  it('accepts names of 2 and 64 characters', () => {
    expect(ProjectName.create('ab').value).toBe('ab');
    expect(ProjectName.create('a'.repeat(64)).value).toHaveLength(64);
  });

  it.each(['a', 'a'.repeat(65), '   ', ' a '])('rejects %j', (name) => {
    expect(() => ProjectName.create(name)).toThrow(InvalidProjectNameError);
  });
});

describe('ProjectDescription', () => {
  it('turns an empty description into null', () => {
    expect(ProjectDescription.create('')).toBeNull();
  });

  it('turns a blank description into null', () => {
    expect(ProjectDescription.create('   ')).toBeNull();
  });

  it('turns a missing description into null', () => {
    expect(ProjectDescription.create(undefined)).toBeNull();
    expect(ProjectDescription.create(null)).toBeNull();
  });

  it('trims the description', () => {
    expect(ProjectDescription.create(' Hi ')?.value).toBe('Hi');
  });

  it('accepts 2000 characters and rejects 2001', () => {
    expect(ProjectDescription.create('a'.repeat(2000))?.value).toHaveLength(2000);
    expect(() => ProjectDescription.create('a'.repeat(2001))).toThrow(
      InvalidProjectDescriptionError,
    );
  });
});

describe('SprintLength', () => {
  it('defaults to 14 days', () => {
    expect(SprintLength.create(undefined).days).toBe(14);
  });

  it.each([7, 14, 21, 28])('accepts %i days', (days) => {
    expect(SprintLength.create(days).days).toBe(days);
  });

  it.each([10, 0, 35])('rejects %i days', (days) => {
    expect(() => SprintLength.create(days)).toThrow(InvalidSprintLengthError);
  });
});
