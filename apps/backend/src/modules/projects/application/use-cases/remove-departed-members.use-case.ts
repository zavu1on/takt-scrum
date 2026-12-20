import { Injectable } from '@nestjs/common';
import { ProjectRepository } from '../ports/project.repository.js';

export interface RemoveDepartedMembersCommand {
  organizationId: string;
  /** Organization memberships that left the organization. */
  membershipIds: string[];
}

/**
 * Takes members who left the organization out of its projects. It runs inside the transaction of
 * the departure, so it opens no `UnitOfWork` of its own.
 */
@Injectable()
export class RemoveDepartedMembersUseCase {
  constructor(private readonly projects: ProjectRepository) {}

  async execute(command: RemoveDepartedMembersCommand): Promise<void> {
    const found = await this.projects.findByMembershipsForUpdate(
      command.organizationId,
      command.membershipIds,
    );
    for (const project of found) {
      project.dropMemberships(command.membershipIds);
      await this.projects.save(project);
    }
  }
}
