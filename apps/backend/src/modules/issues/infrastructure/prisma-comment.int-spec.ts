import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { CommentBody } from '../domain/comment-body.js';
import { Comment } from '../domain/comment.js';
import { anIssue } from '../testing/issue.factory.js';
import { PrismaCommentQuery } from './prisma-comment.query.js';
import { PrismaCommentRepository } from './prisma-comment.repository.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';

const doc = (text: string, mentionId?: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text },
        ...(mentionId === undefined
          ? []
          : [{ type: 'mention', attrs: { id: mentionId, label: 'Вера' } }]),
      ],
    },
  ],
});

describe('PrismaCommentRepository and PrismaCommentQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: PrismaCommentRepository;
  let query: PrismaCommentQuery;
  let userId: string;
  let organizationId: string;
  let projectId: string;
  let issueCounter = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    repository = new PrismaCommentRepository(prisma);
    query = new PrismaCommentQuery(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Анна',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const anIssueRow = async () => {
    issueCounter += 1;
    const issue = anIssue({
      id: newId(),
      organizationId,
      projectId,
      number: issueCounter,
      rank: `i0000${issueCounter}`,
      reporterId: userId,
    });
    await new PrismaIssueRepository(prisma).add(issue);
    return issue.id;
  };

  const aComment = (issueId: string, now: Date, text = 'Looks good', mentions: string[] = []) =>
    Comment.create({
      id: newId(),
      organizationId,
      issueId,
      authorId: userId,
      body: CommentBody.of(doc(text, mentions[0])),
      mentions,
      now,
    });

  it('saves a comment with mentions and reads it back for update', async () => {
    const issueId = await anIssueRow();
    const mentioned = newId();
    const comment = aComment(issueId, new Date('2026-12-14T10:00:00Z'), 'Hi', [mentioned]);
    await repository.save(comment);

    const found = await repository.findForUpdate(issueId, comment.id);

    expect(found?.id).toBe(comment.id);
    expect(found?.authorId).toBe(userId);
    expect(found?.mentions).toEqual([mentioned]);
    expect(found?.body.doc).toEqual(doc('Hi', mentioned));
    expect(found?.createdAt).toEqual(new Date('2026-12-14T10:00:00Z'));
    expect(found?.editedAt).toBeNull();
  });

  it('saves the edit and the deletion of a stored comment', async () => {
    const issueId = await anIssueRow();
    const comment = aComment(issueId, new Date('2026-12-14T10:00:00Z'));
    await repository.save(comment);
    const stored = (await repository.findForUpdate(issueId, comment.id))!;
    stored.edit(userId, CommentBody.of(doc('Edited')), [], new Date('2026-12-14T11:00:00Z'));
    await repository.save(stored);
    const edited = (await repository.findForUpdate(issueId, comment.id))!;
    expect(edited.body.doc).toEqual(doc('Edited'));
    expect(edited.editedAt).toEqual(new Date('2026-12-14T11:00:00Z'));

    edited.delete(userId, new Date('2026-12-14T12:00:00Z'));
    await repository.save(edited);
    const deleted = await repository.findForUpdate(issueId, comment.id);
    expect(deleted?.deletedAt).toEqual(new Date('2026-12-14T12:00:00Z'));
  });

  it('does not find a comment through another issue', async () => {
    const issueId = await anIssueRow();
    const otherIssueId = await anIssueRow();
    const comment = aComment(issueId, new Date());
    await repository.save(comment);

    expect(await repository.findForUpdate(otherIssueId, comment.id)).toBeNull();
  });

  it('lists comments from old to new without the deleted ones', async () => {
    const issueId = await anIssueRow();
    const second = aComment(issueId, new Date('2026-12-14T10:05:00Z'), 'Second');
    const first = aComment(issueId, new Date('2026-12-14T10:00:00Z'), 'First');
    const removed = aComment(issueId, new Date('2026-12-14T10:02:00Z'), 'Removed');
    removed.delete(userId, new Date('2026-12-14T10:03:00Z'));
    for (const comment of [second, removed, first]) await repository.save(comment);

    const list = await query.listByIssue(issueId);

    expect(list.map((comment) => comment.id)).toEqual([first.id, second.id]);
    expect(list[0]).toMatchObject({
      authorId: userId,
      body: doc('First'),
      mentions: [],
      createdAt: new Date('2026-12-14T10:00:00Z'),
      editedAt: null,
    });
  });

  it('lists nothing for an issue without comments', async () => {
    const issueId = await anIssueRow();

    expect(await query.listByIssue(issueId)).toEqual([]);
  });

  it('removes the comments of a deleted issue', async () => {
    const issueId = await anIssueRow();
    const comment = aComment(issueId, new Date());
    await repository.save(comment);

    await prisma.issue.delete({ where: { id: issueId } });

    expect(await prisma.comment.count({ where: { id: comment.id } })).toBe(0);
  });
});
