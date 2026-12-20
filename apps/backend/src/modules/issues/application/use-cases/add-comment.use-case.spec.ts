import { beforeEach, describe, expect, it } from 'vitest';
import { CommentBodyEmptyError, IssueNotFoundError } from '../../domain/issues.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { FakeIssueParticipants } from '../../testing/fake-issue-participants.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryCommentRepository } from '../../testing/in-memory-comment.repository.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { AddCommentUseCase } from './add-comment.use-case.js';

const mention = (id: string, label: string) => ({ type: 'mention', attrs: { id, label } });
const doc = (...inline: object[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: inline }],
});

describe('AddCommentUseCase', () => {
  let comments: InMemoryCommentRepository;
  let participants: FakeIssueParticipants;
  let addComment: AddCommentUseCase;

  beforeEach(async () => {
    comments = new InMemoryCommentRepository();
    participants = new FakeIssueParticipants();
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'issue-1', number: 1 }));
    addComment = new AddCommentUseCase(
      issues,
      comments,
      participants,
      new ImmediateUnitOfWork(),
      new FixedClock(new Date('2026-12-15T09:30:00Z')),
    );
  });

  const add = (body: unknown, ref = 'TKT-1') =>
    addComment.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      authorId: 'user-anna',
      body,
    });

  it('keeps only project members in mentions, each once', async () => {
    participants.addProjectMember('vera');
    participants.addProjectMember('dina');
    const comment = await add(
      doc(
        mention('vera', 'Вера'),
        { type: 'text', text: ' ' },
        mention('boris', 'Борис'),
        mention('vera', 'Вера'),
        mention('dina', 'Дина'),
      ),
    );

    expect(comment.mentions).toEqual(['vera', 'dina']);
    expect(comments.all()).toHaveLength(1);
  });

  it('keeps the mention node of a non-member in the text but not in mentions', async () => {
    const body = doc({ type: 'text', text: 'cc ' }, mention('boris', 'Борис'));
    const comment = await add(body);

    expect(comment.mentions).toEqual([]);
    expect(comment.body.doc).toEqual(body);
  });

  it('stores the comment on the issue with the author', async () => {
    const comment = await add(doc({ type: 'text', text: 'Hi' }));

    expect(comment.issueId).toBe('issue-1');
    expect(comment.authorId).toBe('user-anna');
    expect(comment.organizationId).toBe('org-1');
    expect(comment.createdAt).toEqual(new Date('2026-12-15T09:30:00Z'));
  });

  it('rejects an empty comment', async () => {
    await expect(add(doc({ type: 'text', text: '  ' }))).rejects.toThrow(CommentBodyEmptyError);
  });

  it('rejects an unknown issue', async () => {
    await expect(add(doc({ type: 'text', text: 'Hi' }), 'TKT-99')).rejects.toThrow(
      IssueNotFoundError,
    );
  });
});
