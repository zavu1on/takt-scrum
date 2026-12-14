import { describe, expect, it } from 'vitest';
import { IssueDescription } from './issue-description.js';
import { InvalidIssueDescriptionError } from './issues.errors.js';

/** Builds a JSON document whose serialized size is exactly `bytes` bytes. */
function docOfBytes(bytes: number, filler = 'a'): unknown {
  const overhead = Buffer.byteLength(JSON.stringify({ text: '' }), 'utf8');
  return { text: filler.repeat(bytes - overhead) };
}

describe('IssueDescription', () => {
  it('accepts a document of exactly 65536 bytes', () => {
    const doc = docOfBytes(65_536);
    expect(Buffer.byteLength(JSON.stringify(doc), 'utf8')).toBe(65_536);
    expect(IssueDescription.of(doc).doc).toEqual(doc);
  });

  it('rejects a document one byte over 65536', () => {
    expect(() => IssueDescription.of(docOfBytes(65_537))).toThrow(InvalidIssueDescriptionError);
  });

  it('counts UTF-8 bytes, not characters', () => {
    // Each "я" takes two bytes, so 32 768 of them overflow the limit.
    expect(() => IssueDescription.of({ text: 'я'.repeat(32_768) })).toThrow(
      InvalidIssueDescriptionError,
    );
  });
});
