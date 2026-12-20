import { Injectable } from '@nestjs/common';
import type { Project } from '../../domain/project.js';
import { ProjectUserState } from '../../domain/project-user-state.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { ProjectUserStateRepository } from '../ports/project-user-state.repository.js';
import { ProjectRepository } from '../ports/project.repository.js';

export interface GetProjectCommand {
  organizationId: string;
  membershipId: string;
  key: string;
}

export interface ProjectView {
  project: Project;
  state: ProjectUserState;
}

/** Loads a project of the organization with the personal marks of the member. */
@Injectable()
export class GetProjectUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly states: ProjectUserStateRepository,
  ) {}

  /** @throws ProjectNotFoundError when the organization has no project with the key */
  async execute(command: GetProjectCommand): Promise<ProjectView> {
    const project = await this.projects.findByKey(command.organizationId, command.key);
    if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
    const state =
      (await this.states.find(project.id, command.membershipId)) ??
      ProjectUserState.initial(project.id, command.membershipId);
    return { project, state };
  }
}
