import { Module, OnModuleInit } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { MemberDepartureHandlers } from '../organizations/application/member-departure-handlers.js';
import { ProjectMemberExitHandlers } from '../projects/application/project-member-exit-handlers.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintIssuesGateway } from '../sprints/application/sprint-issues-gateway.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { IssueActionHandlers } from './application/issue-action-handlers.js';
import { BlockSprintIssuesUseCase } from './application/use-cases/block-sprint-issues.use-case.js';
import { LockBacklogUseCase } from './application/use-cases/lock-backlog.use-case.js';
import { FindIssueRefsUseCase } from './application/use-cases/find-issue-refs.use-case.js';
import { BacklogSprints } from './application/ports/backlog-sprints.js';
import { SprintScope } from './application/ports/sprint-scope.js';
import { SprintIssuesQuery } from './application/ports/sprint-issues.query.js';
import { PrismaSprintIssuesQuery } from './infrastructure/prisma-sprint-issues.query.js';
import { IssuesSprintIssuesSource } from './infrastructure/issues-sprint-issues-source.js';
import { SprintsBacklogSprints } from './infrastructure/sprints-backlog-sprints.js';
import { SprintsSprintScope } from './infrastructure/sprints-sprint-scope.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { BoardQuery } from './application/ports/board.query.js';
import { GetBoardUseCase } from './application/use-cases/get-board.use-case.js';
import { MoveIssueOnBoardUseCase } from './application/use-cases/move-issue-on-board.use-case.js';
import { PrismaBoardQuery } from './infrastructure/prisma-board.query.js';
import { BoardController } from './presentation/board.controller.js';
import { BacklogQuery } from './application/ports/backlog.query.js';
import { AssigneePolicy } from './application/ports/assignee-policy.js';
import { ProjectLock } from './application/ports/project-lock.js';
import { IssueDetailQuery } from './application/ports/issue-detail.query.js';
import { Clock } from './application/ports/clock.js';
import { IssueActivityLog } from './application/ports/issue-activity-log.js';
import { IssueHistoryQuery } from './application/ports/issue-history.query.js';
import { CommentQuery } from './application/ports/comment.query.js';
import { CommentRepository } from './application/ports/comment.repository.js';
import { IssueParticipants } from './application/ports/issue-participants.js';
import { IssueUserDirectory } from './application/ports/issue-user-directory.js';
import { LabelRepository } from './application/ports/label.repository.js';
import { IssueNumberSequence } from './application/ports/issue-number-sequence.js';
import { IssueRepository } from './application/ports/issue.repository.js';
import { IssueSearchQuery } from './application/ports/issue-search.query.js';
import { MyIssuesQuery } from './application/ports/my-issues.query.js';
import { VisibleProjects } from './application/ports/visible-projects.js';
import { SearchIssuesUseCase } from './application/use-cases/search-issues.use-case.js';
import { PrismaIssueSearchQuery } from './infrastructure/prisma-issue-search.query.js';
import { IssueSearchController } from './presentation/issue-search.controller.js';
import { AddCommentUseCase } from './application/use-cases/add-comment.use-case.js';
import { CommentCards } from './application/use-cases/comment-cards.js';
import { DeleteCommentUseCase } from './application/use-cases/delete-comment.use-case.js';
import { EditCommentUseCase } from './application/use-cases/edit-comment.use-case.js';
import { GetIssueHistoryUseCase } from './application/use-cases/get-issue-history.use-case.js';
import { ListCommentsUseCase } from './application/use-cases/list-comments.use-case.js';
import { CreateIssueUseCase } from './application/use-cases/create-issue.use-case.js';
import { GetBacklogUseCase } from './application/use-cases/get-backlog.use-case.js';
import { CreateLabelUseCase } from './application/use-cases/create-label.use-case.js';
import { ListLabelsUseCase } from './application/use-cases/list-labels.use-case.js';
import { CarryOverIssuesUseCase } from './application/use-cases/carry-over-issues.use-case.js';
import { BlockIssueUseCase } from './application/use-cases/block-issue.use-case.js';
import { DeleteIssueUseCase } from './application/use-cases/delete-issue.use-case.js';
import { UnblockIssueUseCase } from './application/use-cases/unblock-issue.use-case.js';
import { UpdateIssueUseCase } from './application/use-cases/update-issue.use-case.js';
import { GetIssueUseCase } from './application/use-cases/get-issue.use-case.js';
import { ReleaseAssigneesUseCase } from './application/use-cases/release-assignees.use-case.js';
import { MoveIssueInBacklogUseCase } from './application/use-cases/move-issue-in-backlog.use-case.js';
import { ListMyIssuesUseCase } from './application/use-cases/list-my-issues.use-case.js';
import { StatusChangesQuery } from './application/ports/status-changes.query.js';
import { ListIssuesMovedByUserUseCase } from './application/use-cases/list-issues-moved-by-user.use-case.js';
import { ListSprintWorkUseCase } from './application/use-cases/list-sprint-work.use-case.js';
import { ListStuckIssuesUseCase } from './application/use-cases/list-stuck-issues.use-case.js';
import { PrismaStatusChangesQuery } from './infrastructure/prisma-status-changes.query.js';
import { ContextIssueParticipants } from './infrastructure/context-issue-participants.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { PrismaIssueActivityLog } from './infrastructure/prisma-issue-activity.log.js';
import { PrismaIssueHistoryQuery } from './infrastructure/prisma-issue-history.query.js';
import { PrismaCommentQuery } from './infrastructure/prisma-comment.query.js';
import { PrismaCommentRepository } from './infrastructure/prisma-comment.repository.js';
import { PrismaBacklogQuery } from './infrastructure/prisma-backlog.query.js';
import { AuthIssueUserDirectory } from './infrastructure/auth-issue-user-directory.js';
import { ProjectsAssigneePolicy } from './infrastructure/projects-assignee-policy.js';
import { ProjectsProjectLock } from './infrastructure/projects-project-lock.js';
import { PrismaIssueDetailQuery } from './infrastructure/prisma-issue-detail.query.js';
import { PrismaLabelRepository } from './infrastructure/prisma-label.repository.js';
import { PrismaIssueNumberSequence } from './infrastructure/prisma-issue-number-sequence.js';
import { PrismaIssueRepository } from './infrastructure/prisma-issue.repository.js';
import { PrismaMyIssuesQuery } from './infrastructure/prisma-my-issues.query.js';
import { ProjectsVisibleProjects } from './infrastructure/projects-visible-projects.js';
import { ExampleProjects } from './application/ports/example-projects.js';
import { CreateExampleProjectUseCase } from './application/use-cases/create-example-project.use-case.js';
import { ProjectsExampleProjects } from './infrastructure/projects-example-projects.js';
import { ExampleProjectController } from './presentation/example-project.controller.js';
import { LabelsController } from './presentation/labels.controller.js';
import { IssueHistoryController } from './presentation/issue-history.controller.js';
import { IssueCommentsController } from './presentation/issue-comments.controller.js';
import { IssuesController } from './presentation/issues.controller.js';
import { MyIssuesController } from './presentation/my-issues.controller.js';

/** Issues bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule, ProjectsModule, SprintsModule],
  controllers: [
    IssuesController,
    LabelsController,
    IssueCommentsController,
    IssueHistoryController,
    IssueSearchController,
    BoardController,
    MyIssuesController,
    ExampleProjectController,
  ],
  providers: [
    IssueActionHandlers,
    FindIssueRefsUseCase,
    { provide: IssueRepository, useClass: PrismaIssueRepository },
    { provide: IssueNumberSequence, useClass: PrismaIssueNumberSequence },
    { provide: BacklogQuery, useClass: PrismaBacklogQuery },
    { provide: BoardQuery, useClass: PrismaBoardQuery },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: BacklogSprints, useClass: SprintsBacklogSprints },
    { provide: SprintScope, useClass: SprintsSprintScope },
    { provide: SprintIssuesQuery, useClass: PrismaSprintIssuesQuery },
    { provide: IssueSearchQuery, useClass: PrismaIssueSearchQuery },
    { provide: IssueDetailQuery, useClass: PrismaIssueDetailQuery },
    { provide: IssueUserDirectory, useClass: AuthIssueUserDirectory },
    { provide: LabelRepository, useClass: PrismaLabelRepository },
    { provide: AssigneePolicy, useClass: ProjectsAssigneePolicy },
    { provide: ProjectLock, useClass: ProjectsProjectLock },
    { provide: Clock, useClass: SystemClock },
    { provide: CommentRepository, useClass: PrismaCommentRepository },
    { provide: CommentQuery, useClass: PrismaCommentQuery },
    { provide: IssueActivityLog, useClass: PrismaIssueActivityLog },
    { provide: IssueHistoryQuery, useClass: PrismaIssueHistoryQuery },
    { provide: IssueParticipants, useClass: ContextIssueParticipants },
    { provide: MyIssuesQuery, useClass: PrismaMyIssuesQuery },
    { provide: VisibleProjects, useClass: ProjectsVisibleProjects },
    ListMyIssuesUseCase,
    { provide: StatusChangesQuery, useClass: PrismaStatusChangesQuery },
    ListIssuesMovedByUserUseCase,
    ListSprintWorkUseCase,
    ListStuckIssuesUseCase,
    CommentCards,
    AddCommentUseCase,
    ListCommentsUseCase,
    GetIssueHistoryUseCase,
    EditCommentUseCase,
    DeleteCommentUseCase,
    CreateIssueUseCase,
    { provide: ExampleProjects, useClass: ProjectsExampleProjects },
    CreateExampleProjectUseCase,
    UpdateIssueUseCase,
    BlockIssueUseCase,
    LockBacklogUseCase,
    BlockSprintIssuesUseCase,
    UnblockIssueUseCase,
    DeleteIssueUseCase,
    GetIssueUseCase,
    ListLabelsUseCase,
    CreateLabelUseCase,
    GetBacklogUseCase,
    SearchIssuesUseCase,
    MoveIssueInBacklogUseCase,
    GetBoardUseCase,
    MoveIssueOnBoardUseCase,
    ReleaseAssigneesUseCase,
    CarryOverIssuesUseCase,
    IssuesSprintIssuesSource,
  ],
  exports: [
    IssueActionHandlers,
    FindIssueRefsUseCase,
    ListIssuesMovedByUserUseCase,
    ListSprintWorkUseCase,
    ListStuckIssuesUseCase,
    LockBacklogUseCase,
    BlockSprintIssuesUseCase,
  ],
})
export class IssuesModule implements OnModuleInit {
  constructor(
    private readonly departures: MemberDepartureHandlers,
    private readonly projectExits: ProjectMemberExitHandlers,
    private readonly releaseAssignees: ReleaseAssigneesUseCase,
    private readonly sprintGateway: SprintIssuesGateway,
    private readonly sprintIssuesSource: IssuesSprintIssuesSource,
  ) {}

  /** Users who lose the right to work on issues are released in the transaction of the action. */
  onModuleInit(): void {
    this.sprintGateway.bind(this.sprintIssuesSource);
    this.departures.register(({ organizationId, userIds, actorUserId }) =>
      this.releaseAssignees.execute({ organizationId, projectId: null, userIds, actorUserId }),
    );
    this.projectExits.register(({ organizationId, projectId, userIds, actorUserId }) =>
      this.releaseAssignees.execute({ organizationId, projectId, userIds, actorUserId }),
    );
  }
}
