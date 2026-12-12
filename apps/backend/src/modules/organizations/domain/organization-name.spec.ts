import { describe, expect, it } from 'vitest';
import { OrganizationName } from './organization-name.js';
import { InvalidOrganizationNameError } from './organizations.errors.js';

describe('OrganizationName', () => {
  it('trims spaces around the name', () => {
    expect(OrganizationName.create('  Acme  ').value).toBe('Acme');
  });

  it('accepts 2 and 64 characters', () => {
    expect(OrganizationName.create('Ac').value).toBe('Ac');
    expect(OrganizationName.create('a'.repeat(64)).value).toHaveLength(64);
  });

  it.each([
    ['one character', 'A'],
    ['65 characters', 'a'.repeat(65)],
    ['only spaces', '     '],
  ])('rejects %s', (_label, value) => {
    expect(() => OrganizationName.create(value)).toThrow(InvalidOrganizationNameError);
  });
});
