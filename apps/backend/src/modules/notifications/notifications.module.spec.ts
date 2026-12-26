import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IssueActionHandlers,
  type IssueAction,
} from '../issues/application/issue-action-handlers.js';
import { MemberDepartureHandlers } from '../organizations/application/member-departure-handlers.js';
import { ArrhythmiaHandlers } from '../pulse/application/arrhythmia-handlers.js';
import { RecordArrhythmiaUseCase } from './application/use-cases/record-arrhythmia.use-case.js';
import { RecordNotificationsUseCase } from './application/use-cases/record-notifications.use-case.js';
import { RemoveNotificationsUseCase } from './application/use-cases/remove-notifications.use-case.js';
import { NotificationsModule } from './notifications.module.js';
import { InMemoryNotificationRepository } from './testing/in-memory-notification.repository.js';

const onIssue = {
  organizationId: 'org-1',
  projectId: 'project-1',
  issueId: 'issue-1',
  actorUserId: 'anna',
  occurredAt: new Date('2027-01-11T09:00:00Z'),
};

describe('NotificationsModule', () => {
  let actions: IssueActionHandlers;
  let notifications: InMemoryNotificationRepository;

  beforeEach(() => {
    actions = new IssueActionHandlers();
    notifications = new InMemoryNotificationRepository();
    new NotificationsModule(
      actions,
      new MemberDepartureHandlers(),
      new RecordNotificationsUseCase(notifications),
      new RemoveNotificationsUseCase(notifications),
      new ArrhythmiaHandlers(),
      new RecordArrhythmiaUseCase(notifications, { listForShare: () => Promise.resolve([]) }),
    ).onModuleInit();
  });

  // The action runs inside the transaction of the issue, which must get no new query.
  it.each<[string, IssueAction]>([
    [
      'a change of the estimate or the title',
      {
        ...onIssue,
        kind: 'issueChanged',
        sprintId: 'sprint-1',
        assigneeId: 'vera',
        assigned: false,
        statusChange: null,
      },
    ],
    [
      'a released assignee',
      {
        ...onIssue,
        kind: 'issueChanged',
        sprintId: 'sprint-1',
        assigneeId: null,
        assigned: false,
        statusChange: null,
      },
    ],
    [
      'a move between sprints',
      { ...onIssue, kind: 'issueSprintChanged', fromSprintId: 'sprint-1', toSprintId: null },
    ],
    ['a block or an unblock', { ...onIssue, kind: 'issueBlockChanged', sprintId: 'sprint-1' }],
  ])('does not touch the notifications on %s', async (_name, action) => {
    const add = vi.spyOn(notifications, 'add');
    const remove = vi.spyOn(notifications, 'remove');

    await actions.notify(action);

    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
