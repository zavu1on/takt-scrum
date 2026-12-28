import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintsModule } from '../sprints/sprints.module.js';
import { RetroAuthors } from './application/ports/retro-authors.js';
import { RetroRepository } from './application/ports/retro.repository.js';
import { RetroSprints } from './application/ports/retro-sprints.js';
import { AddRetroCardUseCase } from './application/use-cases/add-retro-card.use-case.js';
import { DeleteRetroCardUseCase } from './application/use-cases/delete-retro-card.use-case.js';
import { EditRetroCardUseCase } from './application/use-cases/edit-retro-card.use-case.js';
import { GetRetroUseCase } from './application/use-cases/get-retro.use-case.js';
import { RetroCardViews } from './application/use-cases/retro-card-views.js';
import { AuthRetroAuthors } from './infrastructure/auth-retro-authors.js';
import { PrismaRetroRepository } from './infrastructure/prisma-retro.repository.js';
import { SprintsRetroSprints } from './infrastructure/sprints-retro-sprints.js';
import { RetroController } from './presentation/retro.controller.js';

/** Retro bounded context: the board of a completed sprint. Nothing of it is public. */
@Module({
  imports: [OrganizationsModule, ProjectsModule, SprintsModule],
  controllers: [RetroController],
  providers: [
    { provide: RetroSprints, useClass: SprintsRetroSprints },
    { provide: RetroRepository, useClass: PrismaRetroRepository },
    { provide: RetroAuthors, useClass: AuthRetroAuthors },
    RetroCardViews,
    GetRetroUseCase,
    AddRetroCardUseCase,
    EditRetroCardUseCase,
    DeleteRetroCardUseCase,
  ],
})
export class RetroModule {}
