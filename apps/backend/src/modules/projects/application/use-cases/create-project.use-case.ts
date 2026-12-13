import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { type CreatorOrganizationRoles, ProjectCreator } from '../../domain/project-creator.js';
import { Project } from '../../domain/project.js';
import { Clock } from '../ports/clock.js';
import { ProjectCreationSettings } from '../ports/project-creation-settings.js';
import { ProjectRepository } from '../ports/project.repository.js';
import { UnitOfWork } from '../ports/unit-of-work.js';

export interface CreateProjectCommand {
  organizationId: string;
  /** The active membership of the creator. */
  membershipId: string;
  organizationRole: CreatorOrganizationRoles;
  key: string;
  name: string;
  description?: string | null;
  sprintLength?: number;
}

/** Creates a project and makes the creator its Lead. */
@Injectable()
export class CreateProjectUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly settings: ProjectCreationSettings,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws ProjectCreationForbiddenError when a Member may not create projects in the organization
   * @throws InvalidProjectKeyError, InvalidProjectNameError, InvalidProjectDescriptionError, InvalidSprintLengthError when a field is invalid
   * @throws ProjectKeyTakenError when another project of the organization, archived or not, has the key
   */
  async execute(command: CreateProjectCommand): Promise<Project> {
    const membersCanCreate = await this.settings.membersCanCreateProjects(
      command.organizationId,
      command.membershipId,
    );
    const creator = ProjectCreator.of(
      command.membershipId,
      command.organizationRole,
      membersCanCreate,
    );
    const project = Project.create(
      {
        organizationId: command.organizationId,
        memberId: newId(),
        key: command.key,
        name: command.name,
        description: command.description,
        sprintLength: command.sprintLength,
      },
      creator,
      newId(),
      this.clock.now(),
    );
    await this.unitOfWork.run(() => this.projects.add(project));
    return project;
  }
}
