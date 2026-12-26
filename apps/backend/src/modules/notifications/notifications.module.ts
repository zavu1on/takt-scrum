import { Module, OnModuleInit } from '@nestjs/common';
import {
  IssueActionHandlers,
  type IssueAction,
} from '../issues/application/issue-action-handlers.js';
import { IssuesModule } from '../issues/issues.module.js';
import { MemberDepartureHandlers } from '../organizations/application/member-departure-handlers.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ArrhythmiaHandlers } from '../pulse/application/arrhythmia-handlers.js';
import { PulseModule } from '../pulse/pulse.module.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { Clock } from './application/ports/clock.js';
import { IssueRefs } from './application/ports/issue-refs.js';
import { NotificationRepository } from './application/ports/notification.repository.js';
import { NotificationUsers } from './application/ports/notification-users.js';
import { SprintProjectMembers } from './application/ports/sprint-project-members.js';
import { SprintRefs } from './application/ports/sprint-refs.js';
import { VisibleProjects } from './application/ports/visible-projects.js';
import { ListNotificationsUseCase } from './application/use-cases/list-notifications.use-case.js';
import { MarkAllNotificationsReadUseCase } from './application/use-cases/mark-all-notifications-read.use-case.js';
import { MarkNotificationReadUseCase } from './application/use-cases/mark-notification-read.use-case.js';
import { RecordArrhythmiaUseCase } from './application/use-cases/record-arrhythmia.use-case.js';
import { RecordNotificationsUseCase } from './application/use-cases/record-notifications.use-case.js';
import { RemoveNotificationsUseCase } from './application/use-cases/remove-notifications.use-case.js';
import { CommentAdded, IssueChanged, MentionsAdded } from './domain/notifiable-action.js';
import { AuthNotificationUsers } from './infrastructure/auth-notification-users.js';
import { IssuesIssueRefs } from './infrastructure/issues-issue-refs.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';
import { ProjectsSprintProjectMembers } from './infrastructure/projects-sprint-project-members.js';
import { ProjectsVisibleProjects } from './infrastructure/projects-visible-projects.js';
import { SprintsSprintRefs } from './infrastructure/sprints-sprint-refs.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { NotificationsController } from './presentation/notifications.controller.js';

/**
 * Notifications bounded context. It learns about actions on issues from `IssueActionHandlers`,
 * about the arrhythmia of a sprint from `ArrhythmiaHandlers` and about departed members from
 * `MemberDepartureHandlers`.
 */
@Module({
  imports: [OrganizationsModule, ProjectsModule, SprintsModule, IssuesModule, PulseModule],
  controllers: [NotificationsController],
  providers: [
    { provide: NotificationRepository, useClass: PrismaNotificationRepository },
    { provide: VisibleProjects, useClass: ProjectsVisibleProjects },
    { provide: IssueRefs, useClass: IssuesIssueRefs },
    { provide: SprintRefs, useClass: SprintsSprintRefs },
    { provide: NotificationUsers, useClass: AuthNotificationUsers },
    { provide: SprintProjectMembers, useClass: ProjectsSprintProjectMembers },
    { provide: Clock, useClass: SystemClock },
    RecordNotificationsUseCase,
    RecordArrhythmiaUseCase,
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
    private readonly arrhythmia: ArrhythmiaHandlers,
    private readonly recordArrhythmia: RecordArrhythmiaUseCase,
  ) {}

  /**
   * Notifications are saved and removed in the transaction of the action, of the saving of the
   * Pulse or of the departure.
   */
  onModuleInit(): void {
    this.issueActions.register((action) => this.onIssueAction(action));
    this.arrhythmia.register((event) => this.recordArrhythmia.execute(event));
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
