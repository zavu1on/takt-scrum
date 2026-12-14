import { describe, expect, it } from 'vitest';
import { Comment } from './comment.js';
import { CommentBody } from './comment-body.js';
import { CommentNotAuthorError, CommentNotFoundError } from './issues.errors.js';

const bodyOf = (value: string) =>
  CommentBody.of({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
  });

const created = new Date('2026-12-01T10:00:00Z');
const later = new Date('2026-12-02T10:00:00Z');

function aComment(overrides: { authorId?: string } = {}): Comment {
  return Comment.create({
    id: 'comment-1',
    organizationId: 'org-1',
    issueId: 'issue-1',
    authorId: overrides.authorId ?? 'anna',
    body: bodyOf('First'),
    mentions: [],
    now: created,
  });
}

describe('Comment', () => {
  describe('creation', () => {
    it('starts without an edit mark and not deleted', () => {
      const comment = aComment();
      expect(comment.createdAt).toEqual(created);
      expect(comment.editedAt).toBeNull();
      expect(comment.deletedAt).toBeNull();
    });
  });

  describe('editing', () => {
    it('lets the author change the body and marks the edit time', () => {
      const comment = aComment();
      comment.edit('anna', bodyOf('Second'), ['vera'], later);
      expect(comment.body).toEqual(bodyOf('Second'));
      expect(comment.mentions).toEqual(['vera']);
      expect(comment.editedAt).toEqual(later);
    });

    it('keeps the creation time', () => {
      const comment = aComment();
      comment.edit('anna', bodyOf('Second'), [], later);
      expect(comment.createdAt).toEqual(created);
    });

    it('rejects an edit by another user and leaves the comment unchanged', () => {
      const comment = aComment();
      expect(() => comment.edit('boris', bodyOf('Hijack'), ['vera'], later)).toThrow(
        CommentNotAuthorError,
      );
      expect(comment.body).toEqual(bodyOf('First'));
      expect(comment.mentions).toEqual([]);
      expect(comment.editedAt).toBeNull();
    });

    it('does not edit a deleted comment', () => {
      const comment = aComment();
      comment.delete('anna', later);
      expect(() => comment.edit('anna', bodyOf('Late'), [], later)).toThrow(CommentNotFoundError);
    });

    it('reports a deleted comment as not found even to a user who is not the author', () => {
      const comment = aComment();
      comment.delete('anna', later);
      expect(() => comment.edit('boris', bodyOf('Late'), [], later)).toThrow(CommentNotFoundError);
    });
  });

  describe('deletion', () => {
    it('lets the author delete the comment and marks the time', () => {
      const comment = aComment();
      comment.delete('anna', later);
      expect(comment.deletedAt).toEqual(later);
    });

    it('rejects a deletion by another user and keeps the comment', () => {
      const comment = aComment();
      expect(() => comment.delete('boris', later)).toThrow(CommentNotAuthorError);
      expect(comment.deletedAt).toBeNull();
    });

    it('does not delete a comment twice', () => {
      const comment = aComment();
      comment.delete('anna', later);
      expect(() => comment.delete('anna', new Date('2026-12-03T10:00:00Z'))).toThrow(
        CommentNotFoundError,
      );
      expect(comment.deletedAt).toEqual(later);
    });
  });
});
