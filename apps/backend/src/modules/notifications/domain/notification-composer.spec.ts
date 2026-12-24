import { describe, expect, it } from 'vitest';
import {
  CommentAdded,
  IssueChanged,
  MentionsAdded,
  type NotifiableAction,
} from './notifiable-action.js';
import { NotificationComposer } from './notification-composer.js';
import { NotificationTypes } from './notification.js';

const occurredAt = new Date('2026-12-24T10:00:00Z');
const about = {
  organizationId: 'org-1',
  projectId: 'project-1',
  issueId: 'issue-1',
  actorUserId: 'anna',
  occurredAt,
};

const anIssueChange = (
  change: Partial<Parameters<typeof IssueChanged.of>[0]> = {},
): NotifiableAction =>
  IssueChanged.of({
    ...about,
    assigneeId: 'vera',
    assigned: false,
    statusChange: null,
    ...change,
  });

const aComment = (comment: Partial<Parameters<typeof CommentAdded.of>[0]> = {}): NotifiableAction =>
  CommentAdded.of({
    ...about,
    commentId: 'comment-1',
    assigneeId: null,
    mentionedUserIds: [],
    ...comment,
  });

/** What a test looks at: who is notified and about what. */
const compose = (action: NotifiableAction) => {
  let next = 0;
  return new NotificationComposer().compose(action, () => `id-${(next += 1)}`);
};
const recipients = (action: NotifiableAction) =>
  compose(action).map(({ userId, type }) => ({ userId, type }));

describe('Notification', () => {
  describe('of an assignment', () => {
    it('notifies the user whom another user made the assignee', () => {
      const [notification, ...rest] = compose(anIssueChange({ assigned: true }));

      expect(rest).toEqual([]);
      expect(notification).toMatchObject({
        id: 'id-1',
        type: NotificationTypes.IssueAssigned,
        organizationId: 'org-1',
        projectId: 'project-1',
        userId: 'vera',
        actorId: 'anna',
        entityType: 'issue',
        entityId: 'issue-1',
        commentId: null,
        payload: {},
        readAt: null,
        createdAt: occurredAt,
      });
    });

    it('notifies nobody when the assignee is cleared', () => {
      expect(recipients(anIssueChange({ assigneeId: null }))).toEqual([]);
    });
  });

  describe('of a status change', () => {
    const statusChange = { from: 'todo', to: 'review' };

    it('notifies the assignee about the old and the new status', () => {
      const [notification, ...rest] = compose(anIssueChange({ statusChange }));

      expect(rest).toEqual([]);
      expect(notification).toMatchObject({
        type: NotificationTypes.IssueStatusChanged,
        userId: 'vera',
        actorId: 'anna',
        payload: { from: 'todo', to: 'review' },
        commentId: null,
      });
    });

    it('notifies nobody when the issue has no assignee', () => {
      expect(recipients(anIssueChange({ assigneeId: null, statusChange }))).toEqual([]);
    });

    it('notifies nobody when the status did not change', () => {
      expect(recipients(anIssueChange({ statusChange: null }))).toEqual([]);
    });

    it('tells only about the assignment when one action assigns and changes the status', () => {
      expect(recipients(anIssueChange({ assigned: true, statusChange }))).toEqual([
        { userId: 'vera', type: NotificationTypes.IssueAssigned },
      ]);
    });
  });

  describe('of an own action', () => {
    it('notifies nobody about an assignment to oneself', () => {
      expect(recipients(anIssueChange({ actorUserId: 'vera', assigned: true }))).toEqual([]);
    });

    it('notifies nobody about a status change of the own issue', () => {
      const statusChange = { from: 'todo', to: 'done' };

      expect(recipients(anIssueChange({ actorUserId: 'vera', statusChange }))).toEqual([]);
    });
  });

  describe('of a mention in a new comment', () => {
    it('notifies each mentioned user once', () => {
      const notifications = compose(aComment({ mentionedUserIds: ['vera', 'dina', 'vera'] }));

      expect(notifications).toMatchObject([
        { userId: 'vera', type: NotificationTypes.CommentMention, commentId: 'comment-1' },
        { userId: 'dina', type: NotificationTypes.CommentMention, commentId: 'comment-1' },
      ]);
      expect(notifications).toHaveLength(2);
    });

    it('does not notify the author who mentions themselves', () => {
      expect(recipients(aComment({ mentionedUserIds: ['anna'] }))).toEqual([]);
    });
  });

  describe('of a comment in my issue', () => {
    it('notifies the assignee', () => {
      expect(compose(aComment({ assigneeId: 'vera' }))).toMatchObject([
        {
          userId: 'vera',
          actorId: 'anna',
          type: NotificationTypes.IssueCommented,
          entityId: 'issue-1',
          commentId: 'comment-1',
          payload: {},
        },
      ]);
    });

    it('notifies nobody when the issue has no assignee, whoever created it', () => {
      expect(recipients(aComment({ assigneeId: null }))).toEqual([]);
    });

    it('does not notify the assignee about their own comment', () => {
      expect(recipients(aComment({ actorUserId: 'vera', assigneeId: 'vera' }))).toEqual([]);
    });

    it('tells a mentioned assignee only about the mention', () => {
      expect(recipients(aComment({ assigneeId: 'vera', mentionedUserIds: ['vera'] }))).toEqual([
        { userId: 'vera', type: NotificationTypes.CommentMention },
      ]);
    });
  });

  describe('of a mention added by an edit', () => {
    const mentionsAdded = (mentionedUserIds: string[]): NotifiableAction =>
      MentionsAdded.of({ ...about, commentId: 'comment-1', mentionedUserIds });

    it('notifies each newly mentioned user about the mention', () => {
      expect(compose(mentionsAdded(['dina']))).toMatchObject([
        { userId: 'dina', type: NotificationTypes.CommentMention, commentId: 'comment-1' },
      ]);
    });

    it('does not notify the author who mentions themselves', () => {
      expect(recipients(mentionsAdded(['anna']))).toEqual([]);
    });
  });
});
