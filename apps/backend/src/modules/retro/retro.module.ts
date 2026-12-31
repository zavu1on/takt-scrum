import { Module } from '@nestjs/common';
import { CheckInsModule } from '../check-ins/check-ins.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { PulseModule } from '../pulse/pulse.module.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { OrganizationCalendar } from './application/ports/organization-calendar.js';
import { ReplayCardiogram } from './application/ports/replay-cardiogram.js';
import { ReplayConfidence } from './application/ports/replay-confidence.js';
import { ReplayIssues } from './application/ports/replay-issues.js';
import { ReplaySprints } from './application/ports/replay-sprints.js';
import { RetroAuthors } from './application/ports/retro-authors.js';
import { RetroRepository } from './application/ports/retro.repository.js';
import { RetroSprints } from './application/ports/retro-sprints.js';
import { RetroChangeHandlers } from './application/retro-change-handlers.js';
import { AddRetroCardUseCase } from './application/use-cases/add-retro-card.use-case.js';
import { DeleteRetroCardUseCase } from './application/use-cases/delete-retro-card.use-case.js';
import { EditRetroCardUseCase } from './application/use-cases/edit-retro-card.use-case.js';
import { GetRetroUseCase } from './application/use-cases/get-retro.use-case.js';
import { GetSprintReplayUseCase } from './application/use-cases/get-sprint-replay.use-case.js';
import { RetroCardViews } from './application/use-cases/retro-card-views.js';
import { AuthRetroAuthors } from './infrastructure/auth-retro-authors.js';
import { CheckInsReplayConfidence } from './infrastructure/check-ins-replay-confidence.js';
import { IssuesReplayIssues } from './infrastructure/issues-replay-issues.js';
import { OrganizationsCalendar } from './infrastructure/organizations-calendar.js';
import { PrismaRetroRepository } from './infrastructure/prisma-retro.repository.js';
import { PulseReplayCardiogram } from './infrastructure/pulse-replay-cardiogram.js';
import { SprintsReplaySprints } from './infrastructure/sprints-replay-sprints.js';
import { SprintsRetroSprints } from './infrastructure/sprints-retro-sprints.js';
import { RetroController } from './presentation/retro.controller.js';

/**
 * Retro bounded context: the board of a completed sprint and the facts shown above it. Other
 * contexts import it only to register in `RetroChangeHandlers`.
 */
@Module({
  imports: [
    OrganizationsModule,
    ProjectsModule,
    SprintsModule,
    IssuesModule,
    PulseModule,
    CheckInsModule,
  ],
  controllers: [RetroController],
  providers: [
    { provide: RetroSprints, useClass: SprintsRetroSprints },
    { provide: RetroRepository, useClass: PrismaRetroRepository },
    { provide: RetroAuthors, useClass: AuthRetroAuthors },
    { provide: OrganizationCalendar, useClass: OrganizationsCalendar },
    { provide: ReplaySprints, useClass: SprintsReplaySprints },
    { provide: ReplayCardiogram, useClass: PulseReplayCardiogram },
    { provide: ReplayConfidence, useClass: CheckInsReplayConfidence },
    { provide: ReplayIssues, useClass: IssuesReplayIssues },
    RetroChangeHandlers,
    RetroCardViews,
    GetSprintReplayUseCase,
    GetRetroUseCase,
    AddRetroCardUseCase,
    EditRetroCardUseCase,
    DeleteRetroCardUseCase,
  ],
  exports: [RetroChangeHandlers],
})
export class RetroModule {}
