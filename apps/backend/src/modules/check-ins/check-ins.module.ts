import { Module } from '@nestjs/common';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { CheckInSentHandlers } from './application/check-in-sent-handlers.js';
import { CheckInIssues } from './application/ports/check-in-issues.js';
import { IssuesCheckInIssues } from './infrastructure/issues-check-in-issues.js';
import { CheckInProjects } from './application/ports/check-in-projects.js';
import { ListTodayCheckInsUseCase } from './application/use-cases/list-today-check-ins.use-case.js';
import { ProjectsCheckInProjects } from './infrastructure/projects-check-in-projects.js';
import { TodayCheckInsController } from './presentation/today-check-ins.controller.js';
import { CheckInUsers } from './application/ports/check-in-users.js';
import { GetCheckInDigestUseCase } from './application/use-cases/get-check-in-digest.use-case.js';
import { AuthCheckInUsers } from './infrastructure/auth-check-in-users.js';
import { CheckInSprints } from './application/ports/check-in-sprints.js';
import { CheckInRepository } from './application/ports/check-in.repository.js';
import { Clock } from './application/ports/clock.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { MovedIssues } from './application/ports/moved-issues.js';
import { ListSprintConfidenceUseCase } from './application/use-cases/list-sprint-confidence.use-case.js';
import { GetCompletedSprintTrendUseCase } from './application/use-cases/get-completed-sprint-trend.use-case.js';
import { GetCheckInDraftUseCase } from './application/use-cases/get-check-in-draft.use-case.js';
import { IssuesMovedIssues } from './infrastructure/issues-moved-issues.js';
import { GetMyCheckInUseCase } from './application/use-cases/get-my-check-in.use-case.js';
import { SendCheckInUseCase } from './application/use-cases/send-check-in.use-case.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { PrismaCheckInRepository } from './infrastructure/prisma-check-in.repository.js';
import { SprintsCheckInSprints } from './infrastructure/sprints-check-in-sprints.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { CheckInsController } from './presentation/check-ins.controller.js';

/**
 * Check-ins bounded context. Another context reads the confidence of a sprint through the exported
 * use cases and learns about a sent check-in from `CheckInSentHandlers`; nothing else is public.
 */
@Module({
  imports: [OrganizationsModule, ProjectsModule, SprintsModule, IssuesModule],
  controllers: [CheckInsController, TodayCheckInsController],
  providers: [
    { provide: CheckInRepository, useClass: PrismaCheckInRepository },
    { provide: CheckInSprints, useClass: SprintsCheckInSprints },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: Clock, useClass: SystemClock },
    { provide: MovedIssues, useClass: IssuesMovedIssues },
    { provide: CheckInIssues, useClass: IssuesCheckInIssues },
    { provide: CheckInProjects, useClass: ProjectsCheckInProjects },
    { provide: CheckInUsers, useClass: AuthCheckInUsers },
    CheckInSentHandlers,
    SendCheckInUseCase,
    GetCheckInDigestUseCase,
    ListTodayCheckInsUseCase,
    GetCheckInDraftUseCase,
    GetMyCheckInUseCase,
    ListSprintConfidenceUseCase,
    GetCompletedSprintTrendUseCase,
  ],
  exports: [CheckInSentHandlers, ListSprintConfidenceUseCase, GetCompletedSprintTrendUseCase],
})
export class CheckInsModule {}
