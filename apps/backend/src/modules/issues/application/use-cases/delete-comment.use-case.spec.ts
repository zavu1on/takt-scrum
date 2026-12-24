import { beforeEach, describe, expect, it } from 'vitest';
import { CommentBody } from '../../domain/comment-body.js';
import { Comment } from '../../domain/comment.js';
import { CommentNotAuthorError, CommentNotFoundError } from '../../domain/issues.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryCommentRepository } from '../../testing/in-memory-comment.repository.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { DeleteCommentUseCase } from './delete-comment.use-case.js';

describe('DeleteCommentUseCase', () => {
  let comments: InMemoryCommentRepository;
  let remove: DeleteCommentUseCase;
  let reported: IssueAction[];

  beforeEach(async () => {
    comments = new InMemoryCommentRepository();
    await comments.save(
      Comment.create({
        id: 'c-1',
        organizationId: 'org-1',
        issueId: 'issue-1',
        authorId: 'vera',
        body: CommentBody.of({
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }],
        }),
        mentions: [],
        now: new Date('2026-12-14T10:00:00Z'),
      }),
    );
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'issue-1', number: 1 }));
    await issues.add(anIssue({ id: 'issue-2', number: 2, rank: 'i00002' }));
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    remove = new DeleteCommentUseCase(
      issues,
      comments,
      new ImmediateUnitOfWork(),
      new FixedClock(new Date('2026-12-15T09:30:00Z')),
      actions,
    );
  });

  const run = (actorId = 'vera', ref = 'TKT-1') =>
    remove.execute({ projectId: 'project-1', projectKey: 'TKT', ref, commentId: 'c-1', actorId });

  it('marks the comment of the author as deleted', async () => {
    await run();

    expect(comments.all()[0]?.deletedAt).toEqual(new Date('2026-12-15T09:30:00Z'));
  });

  it('reports the deletion of the comment', async () => {
    await run();

    expect(reported).toEqual([
      {
        kind: 'commentDeleted',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: 'issue-1',
        commentId: 'c-1',
        actorUserId: 'vera',
        occurredAt: new Date('2026-12-15T09:30:00Z'),
      },
    ]);
  });

  it('keeps the comment when another user deletes it', async () => {
    await expect(run('anna')).rejects.toThrow(CommentNotAuthorError);
    expect(comments.all()[0]?.deletedAt).toBeNull();
  });

  it('reports a second deletion as missing', async () => {
    await run();

    await expect(run()).rejects.toThrow(CommentNotFoundError);
  });

  it('reports a comment of another issue as missing', async () => {
    await expect(run('vera', 'TKT-2')).rejects.toThrow(CommentNotFoundError);
  });
});
