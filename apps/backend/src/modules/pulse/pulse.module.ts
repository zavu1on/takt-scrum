import { Module } from '@nestjs/common';
import { CheckInsModule } from '../check-ins/check-ins.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { Clock } from './application/ports/clock.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { PulseCheckIns } from './application/ports/pulse-check-ins.js';
import { PulseIssues } from './application/ports/pulse-issues.js';
import { PulseParticipants } from './application/ports/pulse-participants.js';
import { PulseSprints } from './application/ports/pulse-sprints.js';
import { GetSprintPulseUseCase } from './application/use-cases/get-sprint-pulse.use-case.js';
import { PulseConfig } from './domain/pulse-config.js';
import { CheckInsPulseCheckIns } from './infrastructure/check-ins-pulse-check-ins.js';
import { IssuesPulseIssues } from './infrastructure/issues-pulse-issues.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { ProjectsPulseParticipants } from './infrastructure/projects-pulse-participants.js';
import { SprintsPulseSprints } from './infrastructure/sprints-pulse-sprints.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { PulseController } from './presentation/pulse.controller.js';

/** Pulse bounded context: the health of an active sprint. No other context depends on it. */
@Module({
  imports: [OrganizationsModule, ProjectsModule, SprintsModule, IssuesModule, CheckInsModule],
  controllers: [PulseController],
  providers: [
    { provide: PulseSprints, useClass: SprintsPulseSprints },
    { provide: PulseIssues, useClass: IssuesPulseIssues },
    { provide: PulseCheckIns, useClass: CheckInsPulseCheckIns },
    { provide: PulseParticipants, useClass: ProjectsPulseParticipants },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: Clock, useClass: SystemClock },
    { provide: PulseConfig, useFactory: () => PulseConfig.default() },
    GetSprintPulseUseCase,
  ],
})
export class PulseModule {}
