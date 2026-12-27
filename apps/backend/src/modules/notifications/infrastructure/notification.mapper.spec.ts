import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  CommentMentionNotification,
  IssueAssignedNotification,
  IssueCommentedNotification,
  IssueStatusChangedNotification,
  SprintArrhythmiaNotification,
} from '../domain/notification.js';
import { notificationMapper, type NotificationRow } from './notification.mapper.js';

const row = (overrides: Partial<NotificationRow> = {}): NotificationRow => ({
  id: 'notification-1',
  organizationId: 'org-1',
  projectId: 'project-1',
  userId: 'vera',
  actorId: 'anna',
  type: 'issue_status_changed',
  entityType: 'issue',
  entityId: 'issue-1',
  commentId: null,
  day: null,
  payload: { from: 'todo', to: 'review' },
  readAt: new Date('2027-01-04T10:00:00Z'),
  createdAt: new Date('2027-01-04T09:00:00Z'),
  ...overrides,
});

describe('notificationMapper.toDomain', () => {
  it('restores the kind, the payload and the time of reading', () => {
    const notification = notificationMapper.toDomain(row());

    expect(notification).toBeInstanceOf(IssueStatusChangedNotification);
    expect(notification.payload).toEqual({ from: 'todo', to: 'review' });
    expect(notification.readAt).toEqual(new Date('2027-01-04T10:00:00Z'));
  });

  it.each([
    ['an unknown kind', { type: 'arrhythmia' }],
    ['an unknown entity', { entityType: 'sprint' }],
    ['a status change without statuses', { payload: {} }],
    ['a comment notification without a comment', { type: 'comment_mention', payload: {} }],
  ])('throws on %s', (_, overrides) => {
    expect(() => notificationMapper.toDomain(row(overrides))).toThrow('Invalid notification');
  });
});

const sprintRow = (overrides: Partial<NotificationRow> = {}): NotificationRow =>
  row({
    actorId: null,
    type: 'sprint_arrhythmia',
    entityType: 'sprint',
    entityId: 'sprint-1',
    day: new Date('2027-01-11'),
    payload: { score: 35 },
    ...overrides,
  });

describe('notificationMapper of the kinds about issues', () => {
  it.each([
    ['issue_assigned', IssueAssignedNotification, null],
    ['issue_commented', IssueCommentedNotification, 'comment-1'],
    ['comment_mention', CommentMentionNotification, 'comment-1'],
  ])('restores %s with its author', (type, kind, commentId) => {
    const notification = notificationMapper.toDomain(row({ type, commentId, payload: {} }));

    expect(notification).toBeInstanceOf(kind);
    expect(notification).toMatchObject({ actorId: 'anna', entityType: 'issue', day: null });
  });

  it('stores no day', () => {
    const columns = notificationMapper.toColumns(notificationMapper.toDomain(row()));

    expect(columns).toMatchObject({ actorId: 'anna', entityType: 'issue', day: null });
  });
});

describe('notificationMapper of the arrhythmia of a sprint', () => {
  it('restores the sprint, the day and the score, without an author', () => {
    const notification = notificationMapper.toDomain(sprintRow());

    expect(notification).toBeInstanceOf(SprintArrhythmiaNotification);
    expect(notification).toMatchObject({
      actorId: null,
      entityType: 'sprint',
      entityId: 'sprint-1',
      day: CalendarDate.parse('2027-01-11'),
      score: 35,
      readAt: new Date('2027-01-04T10:00:00Z'),
    });
  });

  it('stores the day as a date and the score in the payload', () => {
    const columns = notificationMapper.toColumns(notificationMapper.toDomain(sprintRow()));

    expect(columns).toMatchObject({
      actorId: null,
      type: 'sprint_arrhythmia',
      entityType: 'sprint',
      entityId: 'sprint-1',
      commentId: null,
      day: new Date('2027-01-11'),
      payload: { score: 35 },
    });
  });

  it.each([
    ['an issue kind that points to a sprint', row({ entityType: 'sprint' })],
    ['an arrhythmia that points to an issue', sprintRow({ entityType: 'issue' })],
    ['an issue notification without an author', row({ actorId: null })],
    ['an arrhythmia without a day', sprintRow({ day: null })],
    ['an arrhythmia without a score', sprintRow({ payload: {} })],
  ])('throws on %s', (_, stored) => {
    expect(() => notificationMapper.toDomain(stored)).toThrow('Invalid notification');
  });
});
