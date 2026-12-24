import type { NewNotification } from '../domain/notification.js';

/** The data of a notification of Anna to Vera about `issue-1`. */
export function aNewNotification(overrides: Partial<NewNotification> = {}): NewNotification {
  return {
    id: 'notification-1',
    organizationId: 'org-1',
    projectId: 'project-1',
    userId: 'vera',
    actorId: 'anna',
    entityId: 'issue-1',
    createdAt: new Date('2027-01-04T09:00:00Z'),
    ...overrides,
  };
}
