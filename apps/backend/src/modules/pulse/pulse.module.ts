import { Module, type OnModuleInit } from '@nestjs/common';
import { JobScheduler } from '../../jobs/job-scheduler.js';
import { JobsModule } from '../../jobs/jobs.module.js';
import { CheckInsModule } from '../check-ins/check-ins.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintPulseGateway } from '../sprints/application/sprint-pulse-gateway.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { Clock } from './application/ports/clock.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { PulseCheckIns } from './application/ports/pulse-check-ins.js';
import { PulseIssues } from './application/ports/pulse-issues.js';
import { PulseProjects } from './application/ports/pulse-projects.js';
import { PulseParticipants } from './application/ports/pulse-participants.js';
import { PulseSnapshots } from './application/ports/pulse-snapshots.js';
import { PulseSprints } from './application/ports/pulse-sprints.js';
import { SprintPulseMeter } from './application/sprint-pulse-meter.js';
import { TakePulseSnapshotsUseCase } from './application/use-cases/take-pulse-snapshots.use-case.js';
import { GetSprintPulseUseCase } from './application/use-cases/get-sprint-pulse.use-case.js';
import { MeasureSprintPulsesUseCase } from './application/use-cases/measure-sprint-pulses.use-case.js';
import { PulseConfig } from './domain/pulse-config.js';
import { CheckInsPulseCheckIns } from './infrastructure/check-ins-pulse-check-ins.js';
import { IssuesPulseIssues } from './infrastructure/issues-pulse-issues.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { PrismaPulseSnapshots } from './infrastructure/prisma-pulse-snapshots.js';
import { PulseSprintReadings } from './infrastructure/pulse-sprint-readings.js';
import { PulseSnapshotsJob } from './infrastructure/pulse-snapshots.job.js';
import { ProjectsPulseProjects } from './infrastructure/projects-pulse-projects.js';
import { ProjectsPulseParticipants } from './infrastructure/projects-pulse-participants.js';
import { SprintsPulseSprints } from './infrastructure/sprints-pulse-sprints.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { PulseController } from './presentation/pulse.controller.js';

/**
 * Pulse bounded context: the health of an active sprint. No other context imports it; the sprints
 * context gets the Pulse through a gateway that this module binds.
 */
@Module({
  imports: [
    JobsModule,
    OrganizationsModule,
    ProjectsModule,
    SprintsModule,
    IssuesModule,
    CheckInsModule,
  ],
  controllers: [PulseController],
  providers: [
    { provide: PulseSprints, useClass: SprintsPulseSprints },
    { provide: PulseIssues, useClass: IssuesPulseIssues },
    { provide: PulseCheckIns, useClass: CheckInsPulseCheckIns },
    { provide: PulseParticipants, useClass: ProjectsPulseParticipants },
    { provide: PulseProjects, useClass: ProjectsPulseProjects },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: PulseSnapshots, useClass: PrismaPulseSnapshots },
    { provide: Clock, useClass: SystemClock },
    { provide: PulseConfig, useFactory: () => PulseConfig.default() },
    SprintPulseMeter,
    GetSprintPulseUseCase,
    TakePulseSnapshotsUseCase,
    PulseSnapshotsJob,
    MeasureSprintPulsesUseCase,
    PulseSprintReadings,
  ],
})
export class PulseModule implements OnModuleInit {
  constructor(
    private readonly scheduler: JobScheduler,
    private readonly snapshotsJob: PulseSnapshotsJob,
    private readonly sprintPulse: SprintPulseGateway,
    private readonly sprintReadings: PulseSprintReadings,
  ) {}

  onModuleInit(): void {
    this.sprintPulse.bind(this.sprintReadings);
    this.scheduler.register({
      name: 'pulse-snapshots',
      // Every offset of a time zone is a multiple of 15 minutes, so each 18:00 gets a run.
      cron: '*/15 * * * *',
      run: () => this.snapshotsJob.run(),
    });
  }
}
