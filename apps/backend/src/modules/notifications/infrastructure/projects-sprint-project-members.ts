import { Injectable } from '@nestjs/common';
import { ListProjectMembersForShareUseCase } from '../../projects/application/use-cases/list-project-members-for-share.use-case.js';
import { SprintProjectMembers } from '../application/ports/sprint-project-members.js';
import type { SprintMember } from '../domain/sprint-arrhythmia.js';

/** The project members port on the use case of the projects context. */
@Injectable()
export class ProjectsSprintProjectMembers extends SprintProjectMembers {
  constructor(private readonly list: ListProjectMembersForShareUseCase) {
    super();
  }

  async listForShare(organizationId: string, projectId: string): Promise<SprintMember[]> {
    const members = await this.list.execute({ organizationId, projectId });
    return members.map(({ member, info }) => ({
      userId: info.userId,
      role: member.role,
      scrumRole: member.scrumRole,
    }));
  }
}
