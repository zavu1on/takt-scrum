import { Injectable } from '@nestjs/common';
import { type ProjectKeyRef, ProjectRepository } from '../ports/project.repository.js';

export interface ListProjectKeysCommand {
  projectIds: readonly string[];
}

/**
 * Names the keys of projects of any organization for background work. It does not check any
 * permission, so no route may call it.
 */
@Injectable()
export class ListProjectKeysUseCase {
  constructor(private readonly projects: ProjectRepository) {}

  /** @returns the keys of those listed projects that are not archived, in no particular order */
  execute(command: ListProjectKeysCommand): Promise<ProjectKeyRef[]> {
    return this.projects.listKeys(command.projectIds);
  }
}
