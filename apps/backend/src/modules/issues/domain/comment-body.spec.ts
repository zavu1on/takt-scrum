import { describe, expect, it } from 'vitest';
import { CommentBody } from './comment-body.js';
import { CommentBodyEmptyError, CommentBodyTooLargeError } from './issues.errors.js';

const text = (value: string) => ({ type: 'text', text: value });
const mention = (id: string, label = 'Someone') => ({
  type: 'mention',
  attrs: { id, label, mentionSuggestionChar: '@' },
});
const paragraph = (...content: unknown[]) => ({
  type: 'paragraph',
  ...(content.length > 0 ? { content } : {}),
});
const doc = (...content: unknown[]) => ({ type: 'doc', content });

describe('CommentBody', () => {
  describe('emptiness', () => {
    it('rejects a document with one empty paragraph', () => {
      expect(() => CommentBody.of(doc(paragraph()))).toThrow(CommentBodyEmptyError);
    });

    it('rejects a document that has only spaces', () => {
      expect(() => CommentBody.of(doc(paragraph(text('   '), text(' \n\t'))))).toThrow(
        CommentBodyEmptyError,
      );
    });

    it('accepts a document with text', () => {
      const body = CommentBody.of(doc(paragraph(text('Done'))));
      expect(body.doc).toEqual(doc(paragraph(text('Done'))));
    });

    it('accepts a document that has a mention and no text', () => {
      expect(() => CommentBody.of(doc(paragraph(mention('u-1'))))).not.toThrow();
    });

    it('accepts text inside a nested list', () => {
      const list = {
        type: 'bulletList',
        content: [{ type: 'listItem', content: [paragraph(text('Step'))] }],
      };
      expect(() => CommentBody.of(doc(list))).not.toThrow();
    });
  });

  describe('size', () => {
    const docOfBytes = (bytes: number) => {
      const overhead = Buffer.byteLength(JSON.stringify(doc(paragraph(text('')))), 'utf8');
      return doc(paragraph(text('a'.repeat(bytes - overhead))));
    };

    it('accepts a document of exactly 65536 bytes', () => {
      expect(() => CommentBody.of(docOfBytes(65_536))).not.toThrow();
    });

    it('rejects a document one byte over 65536', () => {
      expect(() => CommentBody.of(docOfBytes(65_537))).toThrow(CommentBodyTooLargeError);
    });

    it('counts UTF-8 bytes, not characters', () => {
      expect(() => CommentBody.of(doc(paragraph(text('я'.repeat(32_768)))))).toThrow(
        CommentBodyTooLargeError,
      );
    });
  });

  describe('mentioned users', () => {
    it('lists the mentioned user ids in order of appearance without repeats', () => {
      const body = CommentBody.of(
        doc(paragraph(mention('vera'), text(' and '), mention('dina'), mention('vera'))),
      );
      expect(body.mentionedUserIds()).toEqual(['vera', 'dina']);
    });

    it('finds mentions inside nested lists', () => {
      const list = {
        type: 'orderedList',
        content: [
          { type: 'listItem', content: [paragraph(mention('anna'))] },
          {
            type: 'listItem',
            content: [
              paragraph(text('x')),
              {
                type: 'bulletList',
                content: [{ type: 'listItem', content: [paragraph(mention('vera'))] }],
              },
            ],
          },
        ],
      };
      const body = CommentBody.of(doc(paragraph(mention('dina')), list));
      expect(body.mentionedUserIds()).toEqual(['dina', 'anna', 'vera']);
    });

    it('returns an empty list when nobody is mentioned', () => {
      expect(CommentBody.of(doc(paragraph(text('Hi')))).mentionedUserIds()).toEqual([]);
    });
  });
});
