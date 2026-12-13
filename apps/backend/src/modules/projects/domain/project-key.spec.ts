import { describe, expect, it } from 'vitest';
import { ProjectKey } from './project-key.js';
import { InvalidProjectKeyError } from './projects.errors.js';

describe('ProjectKey', () => {
  it.each(['TK', 'TKT', 'TAKTWB'])('accepts %s', (key) => {
    expect(ProjectKey.create(key).value).toBe(key);
  });

  it.each(['T', 'TAKTWEB', 'tkt', 'TK1', 'TK-T', 'ТКТ', '', ' TKT'])('rejects %j', (key) => {
    expect(() => ProjectKey.create(key)).toThrow(InvalidProjectKeyError);
  });

  describe('suggestNext', () => {
    it('appends the first free letter to a key shorter than six letters', () => {
      const key = ProjectKey.create('TKT');
      expect(key.suggestNext(new Set(['TKT', 'TKTA']))?.value).toBe('TKTB');
    });

    it('suggests TKTA when only the key itself is taken', () => {
      const key = ProjectKey.create('TKT');
      expect(key.suggestNext(new Set(['TKT']))?.value).toBe('TKTA');
    });

    it('replaces the last letter of a six letter key', () => {
      const key = ProjectKey.create('TAKTWB');
      expect(key.suggestNext(new Set(['TAKTWB']))?.value).toBe('TAKTWA');
    });

    it('skips the key itself and taken variants of a six letter key', () => {
      const key = ProjectKey.create('TAKTWA');
      expect(key.suggestNext(new Set(['TAKTWA', 'TAKTWB']))?.value).toBe('TAKTWC');
    });

    it('returns null when every variant is taken', () => {
      const key = ProjectKey.create('TKT');
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
      const taken = new Set(['TKT', ...letters.map((l) => `TKT${l}`)]);
      expect(key.suggestNext(taken)).toBeNull();
    });
  });
});
