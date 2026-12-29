import { Module, type OnModuleInit } from '@nestjs/common';
import { JobScheduler } from '../../jobs/job-scheduler.js';
import { JobsModule } from '../../jobs/jobs.module.js';
import { CheckInSentHandlers } from '../check-ins/application/check-in-sent-handlers.js';
import { CheckInsModule } from '../check-ins/check-ins.module.js';
import { IssueActionHandlers } from '../issues/application/issue-action-handlers.js';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintPulseGateway } from '../sprints/application/sprint-pulse-gateway.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { ArrhythmiaHandlers } from './application/arrhythmia-handlers.js';
import { Clock } from './application/ports/clock.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { PulseCheckIns } from './application/ports/pulse-check-ins.js';
import { PulseIssues } from './application/ports/pulse-issues.js';
import { PulseProjects } from './application/ports/pulse-projects.js';
import { PulseRecalculationQueue } from './application/ports/pulse-recalculation-queue.js';
import { PulseParticipants } from './application/ports/pulse-participants.js';
import { PulseSnapshots } from './application/ports/pulse-snapshots.js';
import { PulseSprints } from './application/ports/pulse-sprints.js';
import { SavedPulses } from './application/ports/saved-pulses.js';
import { SprintPulseMeter } from './application/sprint-pulse-meter.js';
import { SprintPulseRecorder } from './application/sprint-pulse-recorder.js';
import { TakePulseSnapshotsUseCase } from './application/use-cases/take-pulse-snapshots.use-case.js';
import { GetCompletedSprintCardiogramUseCase } from './application/use-cases/get-completed-sprint-cardiogram.use-case.js';
import { GetSprintPulseUseCase } from './application/use-cases/get-sprint-pulse.use-case.js';
import { MeasureSprintPulsesUseCase } from './application/use-cases/measure-sprint-pulses.use-case.js';
import { ReadSprintPulsesUseCase } from './application/use-cases/read-sprint-pulses.use-case.js';
import { RecalculateSprintPulseUseCase } from './application/use-cases/recalculate-sprint-pulse.use-case.js';
import { RequestPulseRecalculationUseCase } from './application/use-cases/request-pulse-recalculation.use-case.js';
import { PulseConfig } from './domain/pulse-config.js';
import { CheckInsPulseCheckIns } from './infrastructure/check-ins-pulse-check-ins.js';
import { IssuesPulseIssues } from './infrastructure/issues-pulse-issues.js';
import {
  PgBossPulseRecalculationQueue,
  PULSE_RECALCULATION_QUEUE_OPTIONS,
} from './infrastructure/pg-boss-pulse-recalculation-queue.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { PrismaPulseSnapshots } from './infrastructure/prisma-pulse-snapshots.js';
import { PrismaSavedPulses } from './infrastructure/prisma-saved-pulses.js';
import { PulseSprintReadings } from './infrastructure/pulse-sprint-readings.js';
import { PulseSnapshotsJob } from './infrastructure/pulse-snapshots.job.js';
import { ProjectsPulseProjects } from './infrastructure/projects-pulse-projects.js';
import { ProjectsPulseParticipants } from './infrastructure/projects-pulse-participants.js';
import { PulseChangeListener } from './infrastructure/pulse-change-listener.js';
import { SprintsPulseSprints } from './infrastructure/sprints-pulse-sprints.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { PulseController } from './presentation/pulse.controller.js';

/**
 * Pulse bounded context: the health of an active sprint. The sprints context does not import it: it
 * gets the Pulse through a gateway that this module binds. Other contexts import it to register in
 * `ArrhythmiaHandlers` or to read the graph of a completed sprint.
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
    { provide: SavedPulses, useClass: PrismaSavedPulses },
    { provide: Clock, useClass: SystemClock },
    { provide: PulseRecalculationQueue, useClass: PgBossPulseRecalculationQueue },
    { provide: PULSE_RECALCULATION_QUEUE_OPTIONS, useValue: {} },
    { provide: PulseConfig, useFactory: () => PulseConfig.default() },
    ArrhythmiaHandlers,
    SprintPulseMeter,
    SprintPulseRecorder,
    GetSprintPulseUseCase,
    GetCompletedSprintCardiogramUseCase,
    TakePulseSnapshotsUseCase,
    PulseSnapshotsJob,
    MeasureSprintPulsesUseCase,
    ReadSprintPulsesUseCase,
    PulseSprintReadings,
    RequestPulseRecalculationUseCase,
    RecalculateSprintPulseUseCase,
    PulseChangeListener,
  ],
  exports: [ArrhythmiaHandlers, GetCompletedSprintCardiogramUseCase],
})
export class PulseModule implements OnModuleInit {
  constructor(
    private readonly scheduler: JobScheduler,
    private readonly snapshotsJob: PulseSnapshotsJob,
    private readonly sprintPulse: SprintPulseGateway,
    private readonly sprintReadings: PulseSprintReadings,
    private readonly issueActions: IssueActionHandlers,
    private readonly checkInsSent: CheckInSentHandlers,
    private readonly changeListener: PulseChangeListener,
  ) {}

  onModuleInit(): void {
    this.sprintPulse.bind(this.sprintReadings);
    this.issueActions.register((action) => this.changeListener.onIssueAction(action));
    this.checkInsSent.register((event) => this.changeListener.onCheckInSent(event));
    this.scheduler.register({
      name: 'pulse-snapshots',
      // Every offset of a time zone is a multiple of 15 minutes, so each 18:00 gets a run.
      cron: '*/15 * * * *',
      run: () => this.snapshotsJob.run(),
    });
  }
}
