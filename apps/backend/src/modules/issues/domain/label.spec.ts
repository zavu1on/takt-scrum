import { describe, expect, it } from 'vitest';
import { InvalidLabelNameError } from './issues.errors.js';
import { Label } from './label.js';
import { LabelColor } from './label-colors.js';
import { LabelName } from './label-name.js';

describe('LabelName', () => {
  it('trims the name', () => {
    expect(LabelName.of('  backend  ').value).toBe('backend');
  });

  it('uses the lower case name as the key', () => {
    expect(LabelName.of('Backend').key).toBe('backend');
  });

  it('accepts 30 characters', () => {
    expect(LabelName.of('a'.repeat(30)).value).toHaveLength(30);
  });

  it.each(['', '   ', 'a'.repeat(31)])('rejects the name "%s"', (raw) => {
    expect(() => LabelName.of(raw)).toThrow(InvalidLabelNameError);
  });
});

describe('LabelColor', () => {
  it('gives the first palette color to the first label', () => {
    expect(LabelColor.forOrdinal(0).value).toBe('violet');
  });

  it('goes around: the ninth label gets the first color again', () => {
    expect(LabelColor.forOrdinal(8).value).toBe(LabelColor.forOrdinal(0).value);
    expect(LabelColor.forOrdinal(7).value).toBe('slate');
  });
});

describe('Label', () => {
  it('is created with a trimmed name and the color for the number of existing labels', () => {
    const label = Label.create({
      id: 'label-1',
      organizationId: 'org-1',
      projectId: 'project-1',
      name: '  backend  ',
      existingCount: 0,
    });
    expect(label.name.value).toBe('backend');
    expect(label.color).toBe('violet');
    expect(label.projectId).toBe('project-1');
  });

  it('gets the first color for the ninth label', () => {
    const label = Label.create({
      id: 'label-9',
      organizationId: 'org-1',
      projectId: 'project-1',
      name: 'ninth',
      existingCount: 8,
    });
    expect(label.color).toBe('violet');
  });

  it('is not created with an empty name', () => {
    expect(() =>
      Label.create({
        id: 'label-1',
        organizationId: 'org-1',
        projectId: 'project-1',
        name: '   ',
        existingCount: 0,
      }),
    ).toThrow(InvalidLabelNameError);
  });
});
