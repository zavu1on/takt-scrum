import { z } from 'zod';

// With the `u` flag a whole surrogate pair is one code point, so only lone halves match.
const LONE_SURROGATE = /\p{Surrogate}/u;

/**
 * Tells whether the database can store the text as it is. PostgreSQL has no NUL in text,
 * and a lone surrogate (half of a character like an emoji) is rejected or silently replaced.
 *
 * @example isStorableText('a\u0000b') // false
 */
export function isStorableText(value: string): boolean {
  return !value.includes('\u0000') && !LONE_SURROGATE.test(value);
}

/** A string the database can store. Add `.trim()`, `.min()` and `.max()` after it. */
export const storableTextSchema = z
  .string()
  .refine(isStorableText, { message: 'The text must not contain NUL or a lone surrogate' });
