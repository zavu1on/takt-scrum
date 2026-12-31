import { Injectable } from '@nestjs/common';
import { CheckProjectKeyAvailabilityUseCase } from '../../projects/application/use-cases/check-project-key-availability.use-case.js';
import { CreateProjectUseCase } from '../../projects/application/use-cases/create-project.use-case.js';
import { CreatorOrganizationRoles } from '../../projects/domain/project-creator.js';
import {
  ExampleProjects,
  type ExampleCreatorRole,
  type NewExampleProject,
} from '../application/ports/example-projects.js';

const CREATOR_ROLES: Record<ExampleCreatorRole, CreatorOrganizationRoles> = {
  owner: CreatorOrganizationRoles.Owner,
  admin: CreatorOrganizationRoles.Admin,
  member: CreatorOrganizationRoles.Member,
};

/** The example project port on the use cases that the projects context owns. */
@Injectable()
export class ProjectsExampleProjects extends ExampleProjects {
  constructor(
    private readonly keys: CheckProjectKeyAvailabilityUseCase,
    private readonly createProject: CreateProjectUseCase,
  ) {
    super();
  }

  async create(project: NewExampleProject): Promise<{ id: string; key: string }> {
    const availability = await this.keys.execute({
      organizationId: project.organizationId,
      key: project.key,
    });
    const created = await this.createProject.execute({
      ...project,
      organizationRole: CREATOR_ROLES[project.organizationRole],
      // Without a suggestion the taken key goes on, and the creation refuses it.
      key: availability.suggestion ?? availability.key,
    });
    return { id: created.id, key: created.key.value };
  }
}
