import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { Clock } from './application/ports/clock.js';
import { ProjectCreationSettings } from './application/ports/project-creation-settings.js';
import { ProjectRepository } from './application/ports/project.repository.js';
import { CheckProjectKeyAvailabilityUseCase } from './application/use-cases/check-project-key-availability.use-case.js';
import { ProjectListQuery } from './application/ports/project-list.query.js';
import { ProjectUserStateRepository } from './application/ports/project-user-state.repository.js';
import { ListProjectsUseCase } from './application/use-cases/list-projects.use-case.js';
import { MarkProjectFavoriteUseCase } from './application/use-cases/mark-project-favorite.use-case.js';
import { RecordProjectOpeningUseCase } from './application/use-cases/record-project-opening.use-case.js';
import { UnmarkProjectFavoriteUseCase } from './application/use-cases/unmark-project-favorite.use-case.js';
import { GetProjectUseCase } from './application/use-cases/get-project.use-case.js';
import { CreateProjectUseCase } from './application/use-cases/create-project.use-case.js';
import { OrganizationsProjectCreationSettings } from './infrastructure/organizations-project-creation-settings.js';
import { PrismaProjectListQuery } from './infrastructure/prisma-project-list.query.js';
import { PrismaProjectUserStateRepository } from './infrastructure/prisma-project-user-state.repository.js';
import { PrismaProjectRepository } from './infrastructure/prisma-project.repository.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { ProjectsController } from './presentation/projects.controller.js';

/** Projects bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule],
  controllers: [ProjectsController],
  providers: [
    { provide: ProjectRepository, useClass: PrismaProjectRepository },
    { provide: ProjectUserStateRepository, useClass: PrismaProjectUserStateRepository },
    { provide: ProjectListQuery, useClass: PrismaProjectListQuery },
    { provide: ProjectCreationSettings, useClass: OrganizationsProjectCreationSettings },
    { provide: Clock, useClass: SystemClock },
    CreateProjectUseCase,
    CheckProjectKeyAvailabilityUseCase,
    GetProjectUseCase,
    ListProjectsUseCase,
    MarkProjectFavoriteUseCase,
    UnmarkProjectFavoriteUseCase,
    RecordProjectOpeningUseCase,
  ],
})
export class ProjectsModule {}
