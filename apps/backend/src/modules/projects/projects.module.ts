import { Module, OnModuleInit } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { MemberDepartureHandlers } from '../organizations/application/member-departure-handlers.js';
import { ProjectMemberExitHandlers } from './application/project-member-exit-handlers.js';
import { OrganizationMemberDirectory } from './application/ports/organization-member-directory.js';
import { Clock } from './application/ports/clock.js';
import { ProjectCreationSettings } from './application/ports/project-creation-settings.js';
import { ProjectRepository } from './application/ports/project.repository.js';
import { CheckProjectKeyAvailabilityUseCase } from './application/use-cases/check-project-key-availability.use-case.js';
import { ProjectListQuery } from './application/ports/project-list.query.js';
import { ProjectUserStateRepository } from './application/ports/project-user-state.repository.js';
import { ListProjectKeysUseCase } from './application/use-cases/list-project-keys.use-case.js';
import { ListProjectsUseCase } from './application/use-cases/list-projects.use-case.js';
import { ListVisibleProjectsUseCase } from './application/use-cases/list-visible-projects.use-case.js';
import { MarkProjectFavoriteUseCase } from './application/use-cases/mark-project-favorite.use-case.js';
import { RecordProjectOpeningUseCase } from './application/use-cases/record-project-opening.use-case.js';
import { UnmarkProjectFavoriteUseCase } from './application/use-cases/unmark-project-favorite.use-case.js';
import { AddProjectMemberUseCase } from './application/use-cases/add-project-member.use-case.js';
import { ChangeProjectMemberUseCase } from './application/use-cases/change-project-member.use-case.js';
import { ListProjectMembersForShareUseCase } from './application/use-cases/list-project-members-for-share.use-case.js';
import { ListProjectMembersUseCase } from './application/use-cases/list-project-members.use-case.js';
import { ListProjectMembersWithPermissionUseCase } from './application/use-cases/list-project-members-with-permission.use-case.js';
import { RemoveProjectMemberUseCase } from './application/use-cases/remove-project-member.use-case.js';
import { RemoveDepartedMembersUseCase } from './application/use-cases/remove-departed-members.use-case.js';
import { FilterProjectMembersUseCase } from './application/use-cases/filter-project-members.use-case.js';
import { CheckProjectAssigneeUseCase } from './application/use-cases/check-project-assignee.use-case.js';
import { ResolveProjectAccessUseCase } from './application/use-cases/resolve-project-access.use-case.js';
import { LockProjectUseCase } from './application/use-cases/lock-project.use-case.js';
import { GetProjectUseCase } from './application/use-cases/get-project.use-case.js';
import { CreateProjectUseCase } from './application/use-cases/create-project.use-case.js';
import { OrganizationsMemberDirectory } from './infrastructure/organizations-member-directory.js';
import { OrganizationsProjectCreationSettings } from './infrastructure/organizations-project-creation-settings.js';
import { PrismaProjectListQuery } from './infrastructure/prisma-project-list.query.js';
import { PrismaProjectUserStateRepository } from './infrastructure/prisma-project-user-state.repository.js';
import { PrismaProjectRepository } from './infrastructure/prisma-project.repository.js';
import { SystemClock } from './infrastructure/system-clock.js';
import { ProjectMembersController } from './presentation/project-members.controller.js';
import { ProjectsController } from './presentation/projects.controller.js';

/** Projects bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule],
  controllers: [ProjectsController, ProjectMembersController],
  providers: [
    { provide: ProjectRepository, useClass: PrismaProjectRepository },
    { provide: ProjectUserStateRepository, useClass: PrismaProjectUserStateRepository },
    { provide: ProjectListQuery, useClass: PrismaProjectListQuery },
    { provide: ProjectCreationSettings, useClass: OrganizationsProjectCreationSettings },
    { provide: OrganizationMemberDirectory, useClass: OrganizationsMemberDirectory },
    { provide: Clock, useClass: SystemClock },
    ProjectMemberExitHandlers,
    CreateProjectUseCase,
    CheckProjectKeyAvailabilityUseCase,
    GetProjectUseCase,
    ResolveProjectAccessUseCase,
    CheckProjectAssigneeUseCase,
    FilterProjectMembersUseCase,
    LockProjectUseCase,
    ListProjectsUseCase,
    ListProjectKeysUseCase,
    ListVisibleProjectsUseCase,
    MarkProjectFavoriteUseCase,
    UnmarkProjectFavoriteUseCase,
    RecordProjectOpeningUseCase,
    ListProjectMembersUseCase,
    ListProjectMembersWithPermissionUseCase,
    ListProjectMembersForShareUseCase,
    AddProjectMemberUseCase,
    ChangeProjectMemberUseCase,
    RemoveProjectMemberUseCase,
    RemoveDepartedMembersUseCase,
  ],
  exports: [
    ResolveProjectAccessUseCase,
    CheckProjectAssigneeUseCase,
    FilterProjectMembersUseCase,
    LockProjectUseCase,
    ListVisibleProjectsUseCase,
    ListProjectMembersWithPermissionUseCase,
    ListProjectMembersForShareUseCase,
    ListProjectKeysUseCase,
    ProjectMemberExitHandlers,
    CheckProjectKeyAvailabilityUseCase,
    CreateProjectUseCase,
  ],
})
export class ProjectsModule implements OnModuleInit {
  constructor(
    private readonly departures: MemberDepartureHandlers,
    private readonly removeDepartedMembers: RemoveDepartedMembersUseCase,
  ) {}

  /** Members who leave an organization are taken out of its projects in the same transaction. */
  onModuleInit(): void {
    this.departures.register((departure) => this.removeDepartedMembers.execute(departure));
  }
}
