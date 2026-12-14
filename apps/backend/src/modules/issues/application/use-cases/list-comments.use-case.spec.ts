import { beforeEach, describe, expect, it } from 'vitest';
import { CommentBody } from '../../domain/comment-body.js';
import { Comment } from '../../domain/comment.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { FakeIssueParticipants } from '../../testing/fake-issue-participants.js';
import { FakeIssueUserDirectory } from '../../testing/fake-issue-user-directory.js';
import { InMemoryCommentQuery } from '../../testing/in-memory-comment.query.js';
import { InMemoryCommentRepository } from '../../testing/in-memory-comment.repository.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { CommentCards } from './comment-cards.js';
import { ListCommentsUseCase } from './list-comments.use-case.js';

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

describe('ListCommentsUseCase', () => {
  let repository: InMemoryCommentRepository;
  let users: FakeIssueUserDirectory;
  let participants: FakeIssueParticipants;
  let list: ListCommentsUseCase;

  beforeEach(async () => {
    repository = new InMemoryCommentRepository();
    users = new FakeIssueUserDirectory();
    participants = new FakeIssueParticipants();
    const issues = new InMemoryIssueRepository();
    await issues.add(anIssue({ id: 'issue-1', number: 1 }));
    await issues.add(anIssue({ id: 'issue-2', number: 2, rank: 'i00002' }));
    list = new ListCommentsUseCase(
      issues,
      new InMemoryCommentQuery(repository),
      new CommentCards(users, participants),
    );
  });

  const comment = async (authorId: string, issueId = 'issue-1', minute = 0) =>
    repository.save(
      Comment.create({
        id: `c-${authorId}-${minute}`,
        organizationId: 'org-1',
        issueId,
        authorId,
        body: CommentBody.of(doc('Hi')),
        mentions: [],
        now: new Date(Date.UTC(2026, 11, 14, 10, minute)),
      }),
    );

  const run = (ref = 'TKT-1') =>
    list.execute({ organizationId: 'org-1', projectId: 'project-1', projectKey: 'TKT', ref });

  it('marks an author who is still in the organization as a current member', async () => {
    users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
    participants.addOrganizationMember('anna');
    await comment('anna');

    const [card] = await run();

    expect(card?.author).toEqual({
      userId: 'anna',
      name: 'Анна',
      avatarUrl: null,
      formerMember: false,
    });
  });

  it('marks an author who left the organization as a former member and keeps the comment', async () => {
    users.add({ userId: 'vera', name: 'Вера', avatarUrl: null });
    await comment('vera');

    const cards = await run();

    expect(cards).toHaveLength(1);
    expect(cards[0]?.author?.formerMember).toBe(true);
    expect(cards[0]?.author?.name).toBe('Вера');
  });

  it('shows no author for a user who deleted the account', async () => {
    await comment('ghost');

    const [card] = await run();

    expect(card?.author).toBeNull();
  });

  it('lists the comments of the issue only, in the order of the query', async () => {
    users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
    participants.addOrganizationMember('anna');
    await comment('anna', 'issue-1', 1);
    await comment('anna', 'issue-2', 2);

    expect((await run()).map((card) => card.id)).toEqual(['c-anna-1']);
    expect(await run('TKT-2')).toHaveLength(1);
  });

  it('rejects an unknown issue', async () => {
    await expect(run('TKT-99')).rejects.toThrow(IssueNotFoundError);
  });
});
