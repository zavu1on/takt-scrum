import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { Clock } from './application/ports/clock.js';
import { ProjectLock } from './application/ports/project-lock.js';
import { CompleteSprintUseCase } from './application/use-cases/complete-sprint.use-case.js';
import { ProjectsProjectLock } from './infrastructure/projects-project-lock.js';
import { OrganizationTimeZone } from './application/ports/organization-time-zone.js';
import { SprintNumberSequence } from './application/ports/sprint-number-sequence.js';
import { SprintIssuesGateway } from './application/sprint-issues-gateway.js';
import { SprintRepository } from './application/ports/sprint.repository.js';
import { SprintScopeRepository } from './application/ports/sprint-scope.repository.js';
import { SprintUserDirectory } from './application/ports/sprint-user-directory.js';
import { AuthSprintUserDirectory } from './infrastructure/auth-sprint-user-directory.js';
import { AddIssueToSprintScopeUseCase } from './application/use-cases/add-issue-to-sprint-scope.use-case.js';
import { GetProjectVelocityUseCase } from './application/use-cases/get-project-velocity.use-case.js';
import { GetSprintDefaultsUseCase } from './application/use-cases/get-sprint-defaults.use-case.js';
import { GetSprintUseCase } from './application/use-cases/get-sprint.use-case.js';
import { GetSprintOverviewUseCase } from './application/use-cases/get-sprint-overview.use-case.js';
import { ListCompletedSprintsUseCase } from './application/use-cases/list-completed-sprints.use-case.js';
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
import { SprintsController } from './presentation/sprints.controller.js';

/** Sprints bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule, ProjectsModule],
  controllers: [SprintsController],
  providers: [
    { provide: SprintRepository, useClass: PrismaSprintRepository },
    { provide: SprintScopeRepository, useClass: PrismaSprintScopeRepository },
    { provide: SprintNumberSequence, useClass: PrismaSprintNumberSequence },
    { provide: OrganizationTimeZone, useClass: OrganizationsTimeZone },
    { provide: Clock, useClass: SystemClock },
    { provide: ProjectLock, useClass: ProjectsProjectLock },
    { provide: SprintUserDirectory, useClass: AuthSprintUserDirectory },
    PlanSprintUseCase,
    StartSprintUseCase,
    CompleteSprintUseCase,
    GetSprintDefaultsUseCase,
    ListCompletedSprintsUseCase,
    ListOpenSprintsUseCase,
    GetSprintUseCase,
    GetProjectVelocityUseCase,
    GetSprintOverviewUseCase,
    AddIssueToSprintScopeUseCase,
    RemoveIssueFromSprintScopeUseCase,
    RecordSprintEstimateChangeUseCase,
    SprintIssuesGateway,
  ],
  exports: [
    ListOpenSprintsUseCase,
    GetSprintUseCase,
    GetProjectVelocityUseCase,
    AddIssueToSprintScopeUseCase,
    RemoveIssueFromSprintScopeUseCase,
    RecordSprintEstimateChangeUseCase,
    SprintIssuesGateway,
  ],
})
export class SprintsModule {}
