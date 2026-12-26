import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import {
  IssueAssignedNotification,
  IssueCommentedNotification,
  SprintArrhythmiaNotification,
} from '../../domain/notification.js';
import {
  InMemoryIssueRefs,
  InMemoryNotificationUsers,
  InMemorySprintRefs,
  InMemoryVisibleProjects,
} from '../../testing/in-memory-lookups.js';
import { InMemoryNotificationRepository } from '../../testing/in-memory-notification.repository.js';
import { aNewNotification } from '../../testing/notification.factory.js';
import { ListNotificationsUseCase } from './list-notifications.use-case.js';

describe('ListNotificationsUseCase', () => {
  const vera = { organizationId: 'org-1', membershipId: 'membership-1', userId: 'vera' };
  const anna = { userId: 'anna', name: 'Анна', avatarUrl: null };
  let notifications: InMemoryNotificationRepository;
  let projects: InMemoryVisibleProjects;
  let issues: InMemoryIssueRefs;
  let users: InMemoryNotificationUsers;
  let sprints: InMemorySprintRefs;
  let useCase: ListNotificationsUseCase;

  beforeEach(() => {
    notifications = new InMemoryNotificationRepository();
    projects = new InMemoryVisibleProjects([{ id: 'project-1', key: 'TKT' }]);
    issues = new InMemoryIssueRefs([{ id: 'issue-1', number: 1, title: 'Настроить CI' }]);
    users = new InMemoryNotificationUsers([anna]);
    sprints = new InMemorySprintRefs([{ id: 'sprint-1', number: 1, name: 'Спринт 1' }]);
    useCase = new ListNotificationsUseCase(notifications, projects, issues, users, sprints);
  });

  it('lists from the newest to the oldest with the author, the issue key and the title', async () => {
    const assigned = IssueAssignedNotification.create(aNewNotification({ id: '1' }));
    const commented = IssueCommentedNotification.create(aNewNotification({ id: '2' }), 'comment-1');
    await notifications.add([assigned, commented]);

    const list = await useCase.execute(vera);

    const issue = { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' };
    expect(list.notifications).toEqual([
      { notification: commented, issue, actor: anna },
      { notification: assigned, issue, actor: anna },
    ]);
    expect(list.unreadCount).toBe(2);
  });

  it('leaves out and does not count the notifications of a project that is not visible', async () => {
    const visible = IssueAssignedNotification.create(aNewNotification({ id: '1' }));
    const archived = IssueAssignedNotification.create(
      aNewNotification({ id: '2', projectId: 'archived-project', entityId: 'issue-1' }),
    );
    await notifications.add([visible, archived]);

    const list = await useCase.execute(vera);

    expect(list.notifications.map((view) => view.notification)).toEqual([visible]);
    expect(list.unreadCount).toBe(1);
  });

  it('leaves the author empty when the account is deleted', async () => {
    await notifications.add([
      IssueAssignedNotification.create(aNewNotification({ actorId: 'deleted-boris' })),
    ]);

    const list = await useCase.execute(vera);

    expect(list.notifications).toEqual([expect.objectContaining({ actor: null })]);
  });

  const anArrhythmia = (id: string, overrides: { projectId?: string; entityId?: string } = {}) => {
    const { actorId: _, ...data } = aNewNotification({ id, entityId: 'sprint-1', ...overrides });
    return SprintArrhythmiaNotification.create(data, {
      day: CalendarDate.parse('2027-01-11'),
      score: 35,
    });
  };

  it('lists a notification of a sprint with its project key, number and name between those of issues', async () => {
    const assigned = IssueAssignedNotification.create(aNewNotification({ id: '1' }));
    const arrhythmia = anArrhythmia('2');
    await notifications.add([assigned, arrhythmia]);

    const list = await useCase.execute(vera);

    expect(list.notifications).toEqual([
      { notification: arrhythmia, sprint: { projectKey: 'TKT', number: 1, name: 'Спринт 1' } },
      {
        notification: assigned,
        issue: { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' },
        actor: anna,
      },
    ]);
    expect(list.unreadCount).toBe(2);
  });

  it('leaves out a notification of a sprint that is not found', async () => {
    await notifications.add([anArrhythmia('1', { entityId: 'unknown-sprint' })]);

    const list = await useCase.execute(vera);

    expect(list.notifications).toEqual([]);
  });

  it('leaves out and does not count a notification of a sprint of an archived project', async () => {
    await notifications.add([anArrhythmia('1', { projectId: 'archived-project' })]);

    const list = await useCase.execute(vera);

    expect(list).toEqual({ notifications: [], unreadCount: 0 });
  });
});
