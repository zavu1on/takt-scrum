import { Injectable } from '@nestjs/common';
import { type ProjectListItem, ProjectListQuery } from '../ports/project-list.query.js';

export interface ListProjectsCommand {
  organizationId: string;
  membershipId: string;
}

/** Lists all projects of the organization with the personal marks of the member. */
@Injectable()
export class ListProjectsUseCase {
  constructor(private readonly list: ProjectListQuery) {}

  execute(command: ListProjectsCommand): Promise<ProjectListItem[]> {
    return this.list.listForMember(command.organizationId, command.membershipId);
  }
}
