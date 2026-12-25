import { Injectable } from '@nestjs/common';
import { ListProjectMembersWithPermissionUseCase } from '../../projects/application/use-cases/list-project-members-with-permission.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import { PulseParticipants } from '../application/ports/pulse-participants.js';

/** Reads the members of a project through the projects context. */
@Injectable()
export class ProjectsPulseParticipants extends PulseParticipants {
  constructor(private readonly listMembers: ListProjectMembersWithPermissionUseCase) {
    super();
  }

  async list(organizationId: string, projectKey: string): Promise<string[]> {
    const members = await this.listMembers.execute({
      organizationId,
      projectKey,
      permission: ProjectPermissions.CheckIn,
    });
    return members.map(({ info }) => info.userId);
  }
}
