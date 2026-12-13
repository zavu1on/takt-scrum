import { Injectable } from '@nestjs/common';
import { type AccessOrganizationRoles, ProjectAccess } from '../../domain/project-access.js';
import type { Project } from '../../domain/project.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { ProjectRepository } from '../ports/project.repository.js';

export interface ResolveProjectAccessCommand {
  organizationId: string;
  membershipId: string;
  organizationRole: AccessOrganizationRoles;
  key: string;
}

export interface ResolvedProjectAccess {
  project: Project;
  access: ProjectAccess;
}

/** Loads a project of the organization and computes what the member may do in it. */
@Injectable()
export class ResolveProjectAccessUseCase {
  constructor(private readonly projects: ProjectRepository) {}

  /** @throws ProjectNotFoundError when the organization has no project with the key */
  async execute(command: ResolveProjectAccessCommand): Promise<ResolvedProjectAccess> {
    const project = await this.projects.findByKey(command.organizationId, command.key);
    if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
    const member =
      project.members.find((candidate) => candidate.membershipId === command.membershipId) ?? null;
    return { project, access: ProjectAccess.of(command.organizationRole, member) };
  }
}
