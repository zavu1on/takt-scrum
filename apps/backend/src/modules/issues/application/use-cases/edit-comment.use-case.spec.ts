import { beforeEach, describe, expect, it } from 'vitest';
import { CommentBody } from '../../domain/comment-body.js';
import { Comment } from '../../domain/comment.js';
import {
  CommentBodyEmptyError,
  CommentNotAuthorError,
  CommentNotFoundError,
} from '../../domain/issues.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { FakeIssueParticipants } from '../../testing/fake-issue-participants.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryCommentRepository } from '../../testing/in-memory-comment.repository.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { EditCommentUseCase } from './edit-comment.use-case.js';

const mention = (id: string, label: string) => ({ type: 'mention', attrs: { id, label } });
const doc = (...inline: object[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: inline }],
});

describe('EditCommentUseCase', () => {
  let comments: InMemoryCommentRepository;
  let participants: FakeIssueParticipants;
  let edit: EditCommentUseCase;
  let reported: IssueAction[];

  beforeEach(async () => {
    comments = new InMemoryCommentRepository();
    participants = new FakeIssueParticipants();
    participants.addProjectMember('vera');
    participants.addProjectMember('dina');
    await comments.save(
      Comment.create({
        id: 'c-1',
        organizationId: 'org-1',
        issueId: 'issue-1',
        authorId: 'anna',
        body: CommentBody.of(doc(mention('vera', 'Вера'))),
        mentions: ['vera'],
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
    edit = new EditCommentUseCase(
      issues,
      comments,
      participants,
      new ImmediateUnitOfWork(),
      new FixedClock(new Date('2026-12-15T09:30:00Z')),
      actions,
    );
  });

  const run = (body: unknown, actorId = 'anna', ref = 'TKT-1', commentId = 'c-1') =>
    edit.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      commentId,
      actorId,
      body,
    });

  it('recalculates mentions from the new text', async () => {
    const comment = await run(doc(mention('dina', 'Дина')));

    expect(comment.mentions).toEqual(['dina']);
    expect(comment.editedAt).toEqual(new Date('2026-12-15T09:30:00Z'));
    expect(comment.createdAt).toEqual(new Date('2026-12-14T10:00:00Z'));
  });

  it('drops the mention of a user who is not a project member', async () => {
    const comment = await run(doc(mention('boris', 'Борис')));

    expect(comment.mentions).toEqual([]);
  });

  it('rejects an edit by another user and keeps the comment', async () => {
    await expect(run(doc({ type: 'text', text: 'x' }), 'boris')).rejects.toThrow(
      CommentNotAuthorError,
    );
    expect(comments.all()[0]?.mentions).toEqual(['vera']);
  });

  it('reports a comment of another issue as missing', async () => {
    await expect(run(doc({ type: 'text', text: 'x' }), 'anna', 'TKT-2')).rejects.toThrow(
      CommentNotFoundError,
    );
  });

  it('rejects an empty text', async () => {
    await expect(run(doc({ type: 'text', text: ' ' }))).rejects.toThrow(CommentBodyEmptyError);
  });

  it('reports only the members whom the comment did not mention before', async () => {
    await run(doc(mention('vera', 'Вера'), mention('dina', 'Дина')));

    expect(reported).toEqual([
      {
        kind: 'mentionsAdded',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: 'issue-1',
        actorUserId: 'anna',
        occurredAt: new Date('2026-12-15T09:30:00Z'),
        commentId: 'c-1',
        mentionedUserIds: ['dina'],
      },
    ]);
  });

  it('reports nothing when the text changes and the mentions stay', async () => {
    await run(doc({ type: 'text', text: 'Ещё раз ' }, mention('vera', 'Вера')));

    expect(reported).toEqual([]);
  });
});
