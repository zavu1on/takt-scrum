import { describe, expect, it } from 'vitest';
import { aNewNotification } from '../testing/notification.factory.js';
import { IssueAssignedNotification } from './notification.js';

describe('Notification', () => {
  it('keeps the time of the first reading when it is marked as read again', () => {
    const notification = IssueAssignedNotification.create(aNewNotification());

    notification.markRead(new Date('2027-01-04T10:00:00Z'));
    notification.markRead(new Date('2027-01-04T11:00:00Z'));

    expect(notification.readAt).toEqual(new Date('2027-01-04T10:00:00Z'));
  });
});
