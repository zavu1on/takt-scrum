import { Injectable } from '@nestjs/common';
import { ProjectListQuery } from '../ports/project-list.query.js';
import type { ListProjectsCommand } from './list-projects.use-case.js';

/** A project whose data the member can see outside of the project page. */
export interface VisibleProject {
  id: string;
  key: string;
  name: string;
}

/**
 * Lists the projects whose data the member sees on the organization home, in the order of the
 * project list. Every member sees every project, so only the archived ones are left out.
 */
@Injectable()
export class ListVisibleProjectsUseCase {
  constructor(private readonly list: ProjectListQuery) {}

  async execute(command: ListProjectsCommand): Promise<VisibleProject[]> {
    const projects = await this.list.listForMember(command.organizationId, command.membershipId);
    return projects
      .filter((project) => project.archivedAt === null)
      .map(({ id, key, name }) => ({ id, key, name }));
  }
}
