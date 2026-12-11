import { describe, expect, it } from 'vitest';
import { InvalidObjectKeyError, ObjectKey } from './object-key.js';

describe('ObjectKey', () => {
  it('accepts a relative path of lowercase segments', () => {
    expect(ObjectKey.of('avatars/0190a1b2-c3d4.webp').value).toBe('avatars/0190a1b2-c3d4.webp');
  });

  it('rejects a key with a parent directory segment', () => {
    expect(() => ObjectKey.of('avatars/../secret')).toThrow(InvalidObjectKeyError);
    expect(() => ObjectKey.of('..')).toThrow(InvalidObjectKeyError);
  });

  it('rejects a key with a current directory segment', () => {
    expect(() => ObjectKey.of('avatars/./a.webp')).toThrow(InvalidObjectKeyError);
  });

  it('rejects a key with a leading slash', () => {
    expect(() => ObjectKey.of('/avatars/a.webp')).toThrow(InvalidObjectKeyError);
  });

  it('rejects a key with an empty segment', () => {
    expect(() => ObjectKey.of('avatars//a.webp')).toThrow(InvalidObjectKeyError);
    expect(() => ObjectKey.of('avatars/')).toThrow(InvalidObjectKeyError);
  });

  it('rejects an empty key', () => {
    expect(() => ObjectKey.of('')).toThrow(InvalidObjectKeyError);
  });

  it.each([
    'avatars/A.webp',
    'avatars/a b.webp',
    'avatars\\a.webp',
    'avatars/a%2e.webp',
    'avatars/ä.webp',
  ])('rejects the key %j with characters outside [a-z0-9._-]', (key) => {
    expect(() => ObjectKey.of(key)).toThrow(InvalidObjectKeyError);
  });

  it('accepts a key of 512 characters and rejects one of 513', () => {
    const key512 = `${'a'.repeat(255)}/${'a'.repeat(256)}`;

    expect(key512).toHaveLength(512);
    expect(ObjectKey.of(key512).value).toBe(key512);
    expect(() => ObjectKey.of(`${key512}a`)).toThrow(InvalidObjectKeyError);
  });
});
