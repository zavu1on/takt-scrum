import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_ERROR_CODES,
  notificationsResponseSchema,
  readAllNotificationsRequestSchema,
} from '../index.js';

const assigned = {
  id: '0190a1b2-0000-7000-8000-000000000001',
  type: 'issue_assigned',
  createdAt: '2026-12-24T10:00:00.000Z',
  readAt: null,
  actor: { userId: 'user-anna', name: 'Анна', avatarUrl: null },
  issue: { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' },
};
const mention = {
  ...assigned,
  id: '0190a1b2-0000-7000-8000-000000000002',
  type: 'comment_mention',
  readAt: '2026-12-24T11:00:00.000Z',
};
const commented = {
  ...assigned,
  id: '0190a1b2-0000-7000-8000-000000000003',
  type: 'issue_commented',
};
const statusChanged = {
  ...assigned,
  id: '0190a1b2-0000-7000-8000-000000000004',
  type: 'issue_status_changed',
  from: 'todo',
  to: 'review',
};
const arrhythmia = {
  id: '0190a1b2-0000-7000-8000-000000000005',
  type: 'sprint_arrhythmia',
  createdAt: '2026-12-24T12:00:00.000Z',
  readAt: null,
  sprint: { projectKey: 'TKT', number: 1, name: 'Спринт 1' },
  score: 35,
};

describe('notificationsResponseSchema', () => {
  it('accepts all five kinds and keeps their order', () => {
    const response = {
      notifications: [arrhythmia, statusChanged, commented, mention, assigned],
      unreadCount: 4,
    };
    expect(notificationsResponseSchema.safeParse(response).data).toEqual(response);
  });
});

const parseOne = (notification: unknown) =>
  notificationsResponseSchema.safeParse({ notifications: [notification], unreadCount: 1 });

describe('notificationsResponseSchema edge cases', () => {
  it('accepts an empty author of a deleted account', () => {
    expect(parseOne({ ...assigned, actor: null }).success).toBe(true);
  });

  it('accepts an empty list with nothing unread', () => {
    const response = { notifications: [], unreadCount: 0 };
    expect(notificationsResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('drops the text of a comment', () => {
    const result = parseOne({ ...commented, text: 'Секрет' });
    expect(result.data?.notifications[0]).toEqual(commented);
  });

  it('rejects an unknown kind', () => {
    expect(parseOne({ ...assigned, type: 'issue_blocked' }).success).toBe(false);
  });

  it.each(['from', 'to'])('rejects a status change without %s', (field) => {
    const notification: Record<string, unknown> = { ...statusChanged };
    delete notification[field];
    expect(parseOne(notification).success).toBe(false);
  });

  it('rejects a notification without an issue', () => {
    const { issue: _issue, ...notification } = assigned;
    expect(parseOne(notification).success).toBe(false);
  });

  it('rejects a pulse score of 101', () => {
    expect(parseOne({ ...arrhythmia, score: 101 }).success).toBe(false);
  });

  it.each(['sprint', 'score'])('rejects an arrhythmia notification without %s', (field) => {
    const notification: Record<string, unknown> = { ...arrhythmia };
    delete notification[field];
    expect(parseOne(notification).success).toBe(false);
  });

  it.each([
    ['a project key in lower case', { projectKey: 'tkt' }],
    ['the number 0', { number: 0 }],
    ['no project key', { projectKey: undefined }],
    ['no number', { number: undefined }],
    ['no name', { name: undefined }],
  ])('rejects an arrhythmia notification about a sprint with %s', (_case, change) => {
    const sprint = { ...arrhythmia.sprint, ...change };
    expect(parseOne({ ...arrhythmia, sprint }).success).toBe(false);
  });

  it('drops an author and an issue from an arrhythmia notification', () => {
    const { actor, issue } = assigned;
    const result = parseOne({ ...arrhythmia, actor, issue });
    expect(result.data?.notifications[0]).toStrictEqual(arrhythmia);
  });

  it('rejects a negative unread count', () => {
    const response = { notifications: [], unreadCount: -1 };
    expect(notificationsResponseSchema.safeParse(response).success).toBe(false);
  });
});

describe('readAllNotificationsRequestSchema', () => {
  const through = '0190a1b2-0000-7000-8000-000000000001';

  it('accepts the id of the newest seen notification', () => {
    expect(readAllNotificationsRequestSchema.safeParse({ through }).data).toEqual({ through });
  });

  it.each([
    ['an empty body', {}],
    ['a string that is not a UUID', { through: 'latest' }],
    ['an extra field', { through, all: true }],
  ])('rejects %s', (_case, body) => {
    expect(readAllNotificationsRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('NOTIFICATION_ERROR_CODES', () => {
  it('contains the code of a notification that is not found', () => {
    expect(NOTIFICATION_ERROR_CODES).toContain('NOTIFICATION_NOT_FOUND');
  });
});
