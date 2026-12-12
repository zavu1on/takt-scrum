import { describe, expect, it } from 'vitest';
import { InvalidSlugError } from './organizations.errors.js';
import { Slug } from './slug.js';

describe('Slug', () => {
  it.each(['acme', 'acme-2', 'a1b', 'a'.repeat(40)])('accepts %s', (value) => {
    expect(Slug.create(value).value).toBe(value);
  });

  it.each(['Acme', 'ac', '-acme', 'acme-', 'ac--me', 'acme_team', 'a'.repeat(41), ''])(
    'rejects %s',
    (value) => {
      expect(() => Slug.create(value)).toThrow(InvalidSlugError);
    },
  );

  describe('suggestNext', () => {
    it('suggests the suffix -2 when only the slug itself is taken', () => {
      expect(Slug.create('acme').suggestNext(['acme']).value).toBe('acme-2');
    });

    it('suggests the first free suffix when acme and acme-2 are taken', () => {
      expect(Slug.create('acme').suggestNext(['acme', 'acme-2']).value).toBe('acme-3');
    });

    it('skips taken suffixes and keeps the first gap', () => {
      expect(Slug.create('acme').suggestNext(['acme', 'acme-2', 'acme-4']).value).toBe('acme-3');
    });

    it('shortens a long slug so that the suggestion still fits 40 characters', () => {
      const suggestion = Slug.create('a'.repeat(40)).suggestNext(['a'.repeat(40)]);

      expect(suggestion.value).toBe(`${'a'.repeat(38)}-2`);
    });
  });
});
