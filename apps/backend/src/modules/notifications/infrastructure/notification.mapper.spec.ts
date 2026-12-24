import { describe, expect, it } from 'vitest';
import { IssueStatusChangedNotification } from '../domain/notification.js';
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
