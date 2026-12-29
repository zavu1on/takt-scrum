import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { Clock } from './application/ports/clock.js';
import { ProjectLock } from './application/ports/project-lock.js';
import { VisibleProjects } from './application/ports/visible-projects.js';
import { FindSprintByNumberUseCase } from './application/use-cases/find-sprint-by-number.use-case.js';
import { FindSprintRefsUseCase } from './application/use-cases/find-sprint-refs.use-case.js';
import { GetActiveSprintCardsUseCase } from './application/use-cases/get-active-sprint-cards.use-case.js';
import { ListAllActiveSprintsUseCase } from './application/use-cases/list-all-active-sprints.use-case.js';
import { ListActiveSprintsUseCase } from './application/use-cases/list-active-sprints.use-case.js';
import { ProjectsVisibleProjects } from './infrastructure/projects-visible-projects.js';
import { CompleteSprintUseCase } from './application/use-cases/complete-sprint.use-case.js';
import { ProjectsProjectLock } from './infrastructure/projects-project-lock.js';
import { OrganizationTimeZone } from './application/ports/organization-time-zone.js';
import { SprintNumberSequence } from './application/ports/sprint-number-sequence.js';
import { SprintIssuesGateway } from './application/sprint-issues-gateway.js';
import { SprintPulseGateway } from './application/sprint-pulse-gateway.js';
import { SprintScopeLogReader } from './application/sprint-scope-log-reader.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { GetSprintBurndownUseCase } from './application/use-cases/get-sprint-burndown.use-case.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { SprintRepository } from './application/ports/sprint.repository.js';
import { SprintScopeRepository } from './application/ports/sprint-scope.repository.js';
import { SprintUserDirectory } from './application/ports/sprint-user-directory.js';
import { AuthSprintUserDirectory } from './infrastructure/auth-sprint-user-directory.js';
import { AddIssueToSprintScopeUseCase } from './application/use-cases/add-issue-to-sprint-scope.use-case.js';
import { GetProjectVelocityUseCase } from './application/use-cases/get-project-velocity.use-case.js';
import { GetVelocityReportUseCase } from './application/use-cases/get-velocity-report.use-case.js';
import { GetSprintDefaultsUseCase } from './application/use-cases/get-sprint-defaults.use-case.js';
import { GetSprintUseCase } from './application/use-cases/get-sprint.use-case.js';
import { GetSprintScopeUseCase } from './application/use-cases/get-sprint-scope.use-case.js';
import { ListSprintStaysUseCase } from './application/use-cases/list-sprint-stays.use-case.js';
import { GetSprintOverviewUseCase } from './application/use-cases/get-sprint-overview.use-case.js';
import { ListCompletedSprintsUseCase } from './application/use-cases/list-completed-sprints.use-case.js';
import { ListStartedSprintsUseCase } from './application/use-cases/list-started-sprints.use-case.js';
import { ListOpenSprintsUseCase } from './application/use-cases/list-open-sprints.use-case.js';
import { PlanSprintUseCase } from './application/use-cases/plan-sprint.use-case.js';
import { RecordSprintEstimateChangeUseCase } from './application/use-cases/record-sprint-estimate-change.use-case.js';
import { RemoveIssueFromSprintScopeUseCase } from './application/use-cases/remove-issue-from-sprint-scope.use-case.js';
import { StartSprintUseCase } from './application/use-cases/start-sprint.use-case.js';
import { OrganizationsTimeZone } from './infrastructure/organizations-time-zone.js';
import { PrismaSprintNumberSequence } from './infrastructure/prisma-sprint-number-sequence.js';
import { PrismaSprintRepository } from './infrastructure/prisma-sprint.repository.js';
import { PrismaSprintScopeRepository } from './infrastructure/prisma-sprint-scope.repository.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { ActiveSprintsController } from './presentation/active-sprints.controller.js';
import { SprintsController } from './presentation/sprints.controller.js';

/** Sprints bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule, ProjectsModule],
  controllers: [SprintsController, ActiveSprintsController],
  providers: [
    { provide: SprintRepository, useClass: PrismaSprintRepository },
    { provide: SprintScopeRepository, useClass: PrismaSprintScopeRepository },
    { provide: SprintNumberSequence, useClass: PrismaSprintNumberSequence },
    { provide: OrganizationTimeZone, useClass: OrganizationsTimeZone },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: Clock, useClass: SystemClock },
    { provide: ProjectLock, useClass: ProjectsProjectLock },
    { provide: SprintUserDirectory, useClass: AuthSprintUserDirectory },
    { provide: VisibleProjects, useClass: ProjectsVisibleProjects },
    ListActiveSprintsUseCase,
    ListAllActiveSprintsUseCase,
    FindSprintRefsUseCase,
    FindSprintByNumberUseCase,
    GetActiveSprintCardsUseCase,
    PlanSprintUseCase,
    StartSprintUseCase,
    CompleteSprintUseCase,
    GetSprintDefaultsUseCase,
    ListCompletedSprintsUseCase,
    ListStartedSprintsUseCase,
    ListOpenSprintsUseCase,
    GetSprintUseCase,
    GetSprintScopeUseCase,
    ListSprintStaysUseCase,
    GetProjectVelocityUseCase,
    GetVelocityReportUseCase,
    GetSprintOverviewUseCase,
    GetSprintBurndownUseCase,
    SprintScopeLogReader,
    AddIssueToSprintScopeUseCase,
    RemoveIssueFromSprintScopeUseCase,
    RecordSprintEstimateChangeUseCase,
    SprintIssuesGateway,
    SprintPulseGateway,
  ],
  exports: [
    ListActiveSprintsUseCase,
    ListAllActiveSprintsUseCase,
    FindSprintRefsUseCase,
    FindSprintByNumberUseCase,
    ListOpenSprintsUseCase,
    GetSprintUseCase,
    GetSprintScopeUseCase,
    ListSprintStaysUseCase,
    ListSprintStaysUseCase,
    GetProjectVelocityUseCase,
    AddIssueToSprintScopeUseCase,
    RemoveIssueFromSprintScopeUseCase,
    RecordSprintEstimateChangeUseCase,
    SprintIssuesGateway,
    SprintPulseGateway,
  ],
})
export class SprintsModule {}
