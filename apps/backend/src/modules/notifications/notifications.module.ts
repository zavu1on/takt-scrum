import { Module, OnModuleInit } from '@nestjs/common';
import {
  IssueActionHandlers,
  type IssueAction,
} from '../issues/application/issue-action-handlers.js';
import { IssuesModule } from '../issues/issues.module.js';
import { MemberDepartureHandlers } from '../organizations/application/member-departure-handlers.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { Clock } from './application/ports/clock.js';
import { IssueRefs } from './application/ports/issue-refs.js';
import { NotificationRepository } from './application/ports/notification.repository.js';
import { NotificationUsers } from './application/ports/notification-users.js';
import { VisibleProjects } from './application/ports/visible-projects.js';
import { ListNotificationsUseCase } from './application/use-cases/list-notifications.use-case.js';
import { MarkAllNotificationsReadUseCase } from './application/use-cases/mark-all-notifications-read.use-case.js';
import { MarkNotificationReadUseCase } from './application/use-cases/mark-notification-read.use-case.js';
import { RecordNotificationsUseCase } from './application/use-cases/record-notifications.use-case.js';
import { RemoveNotificationsUseCase } from './application/use-cases/remove-notifications.use-case.js';
import { CommentAdded, IssueChanged, MentionsAdded } from './domain/notifiable-action.js';
import { AuthNotificationUsers } from './infrastructure/auth-notification-users.js';
import { IssuesIssueRefs } from './infrastructure/issues-issue-refs.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';
import { ProjectsVisibleProjects } from './infrastructure/projects-visible-projects.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { NotificationsController } from './presentation/notifications.controller.js';

/**
 * Notifications bounded context. It learns about actions on issues from `IssueActionHandlers`
 * and about departed members from `MemberDepartureHandlers`.
 */
@Module({
  imports: [OrganizationsModule, ProjectsModule, IssuesModule],
  controllers: [NotificationsController],
  providers: [
    { provide: NotificationRepository, useClass: PrismaNotificationRepository },
    { provide: VisibleProjects, useClass: ProjectsVisibleProjects },
    { provide: IssueRefs, useClass: IssuesIssueRefs },
    { provide: NotificationUsers, useClass: AuthNotificationUsers },
    { provide: Clock, useClass: SystemClock },
    RecordNotificationsUseCase,
    RemoveNotificationsUseCase,
    ListNotificationsUseCase,
    MarkNotificationReadUseCase,
    MarkAllNotificationsReadUseCase,
  ],
})
export class NotificationsModule implements OnModuleInit {
  constructor(
    private readonly issueActions: IssueActionHandlers,
    private readonly departures: MemberDepartureHandlers,
    private readonly record: RecordNotificationsUseCase,
    private readonly remove: RemoveNotificationsUseCase,
  ) {}

  /** Notifications are saved and removed in the transaction of the action or the departure. */
  onModuleInit(): void {
    this.issueActions.register((action) => this.onIssueAction(action));
    this.departures.register(({ organizationId, userIds }) =>
      this.remove.execute({ organizationId, userIds }),
    );
  }

  private onIssueAction(action: IssueAction): Promise<void> {
    switch (action.kind) {
      case 'issueSprintChanged':
      case 'issueBlockChanged':
        return Promise.resolve();
      case 'issueDeleted':
        return this.remove.execute({ issueId: action.issueId });
      case 'commentDeleted':
        return this.remove.execute({ commentId: action.commentId });
      case 'issueChanged':
        // Other changes tell nobody anything, and the transaction of the issue gets no new query.
        if (!action.assigned && action.statusChange === null) return Promise.resolve();
        return this.record.execute(IssueChanged.of(action));
      case 'commentAdded':
        return this.record.execute(CommentAdded.of(action));
      case 'mentionsAdded':
        return this.record.execute(MentionsAdded.of(action));
    }
  }
}
