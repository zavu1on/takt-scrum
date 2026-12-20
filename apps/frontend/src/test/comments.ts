import type { CommentAuthor } from '@takt/contracts';
import type { JSONContent } from '@tiptap/react';
import { http, HttpResponse } from 'msw';
import type { IssueComment } from '@/entities/comment';

let counter = 0;

/** A paragraph document with the given text. */
export const textDoc = (text: string): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** A comment as `GET .../comments` returns it. Written by Анна without edits by default. */
export function makeComment(overrides: Partial<IssueComment> = {}): IssueComment {
  counter += 1;
  return {
    id: `4d5e6f70-1a2b-4c3d-8e4f-${String(counter).padStart(12, '0')}`,
    body: textDoc(`Комментарий ${counter}`),
    author: {
      userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11',
      name: 'Анна',
      avatarUrl: null,
      formerMember: false,
    },
    mentionedUserIds: [],
    createdAt: `2026-01-0${(counter % 9) + 1}T10:00:00.000Z`,
    editedAt: null,
    ...overrides,
  };
}

/** An author of a comment. */
export const authorOf = (name: string, userId: string, formerMember = false): CommentAuthor => ({
  userId,
  name,
  avatarUrl: null,
  formerMember,
});

const COMMENTS_PATH = '*/api/organizations/:orgId/projects/:key/issues/:issueRef/comments';

/** Answers `GET .../comments` with the given list. */
export const commentsAre = (list: IssueComment[]) =>
  http.get(COMMENTS_PATH, () => HttpResponse.json(list));

/** Answers `GET .../comments` with an API error. */
export const commentsFail = (status = 500) =>
  http.get(COMMENTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/**
 * Answers `POST .../comments` with `201` and the new comment of `author`, and reports the body.
 * The server is the only place that sets the author, the id and the mentions.
 */
export const commentIsCreated = (author: CommentAuthor, onCreate?: (body: JSONContent) => void) =>
  http.post(COMMENTS_PATH, async ({ request }) => {
    const { body } = (await request.json()) as { body: JSONContent };
    onCreate?.(body);
    return HttpResponse.json(makeComment({ body, author, createdAt: '2026-02-01T10:00:00.000Z' }), {
      status: 201,
    });
  });

/** Answers `POST .../comments` with an API error. */
export const commentCreationFails = (status = 500) =>
  http.post(COMMENTS_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

const COMMENT_PATH = `${COMMENTS_PATH}/:commentId`;

/** Answers `PATCH .../comments/:commentId` with the edited comment, and reports the body. */
export const commentIsEdited = (list: IssueComment[], onEdit?: (body: JSONContent) => void) =>
  http.patch(COMMENT_PATH, async ({ request, params }) => {
    const { body } = (await request.json()) as { body: JSONContent };
    onEdit?.(body);
    const base = list.find((comment) => comment.id === params.commentId) ?? makeComment();
    return HttpResponse.json({ ...base, body, editedAt: '2026-02-02T10:00:00.000Z' });
  });

/** Answers `PATCH .../comments/:commentId` with an API error. */
export const commentEditFails = (status = 500) =>
  http.patch(COMMENT_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );

/** Answers `DELETE .../comments/:commentId` with `204` and reports the comment id. */
export const commentIsDeleted = (onDelete?: (commentId: string) => void) =>
  http.delete(COMMENT_PATH, ({ params }) => {
    onDelete?.(String(params.commentId));
    return new HttpResponse(null, { status: 204 });
  });

/** Answers `DELETE .../comments/:commentId` with an API error. */
export const commentDeletionFails = (status = 500) =>
  http.delete(COMMENT_PATH, () =>
    HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status }),
  );
