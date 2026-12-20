import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ProjectUserStateRepository } from '../application/ports/project-user-state.repository.js';
import { ProjectUserState } from '../domain/project-user-state.js';

@Injectable()
export class PrismaProjectUserStateRepository extends ProjectUserStateRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(projectId: string, membershipId: string): Promise<ProjectUserState | null> {
    const row = await this.prisma.db.projectUserState.findUnique({
      where: { projectId_membershipId: { projectId, membershipId } },
    });
    return row === null
      ? null
      : ProjectUserState.restore({
          projectId: row.projectId,
          membershipId: row.membershipId,
          favoritedAt: row.favoritedAt,
          lastOpenedAt: row.lastOpenedAt,
        });
  }

  saveFavorite(state: ProjectUserState): Promise<void> {
    return this.upsertColumn(state, { favoritedAt: state.favoritedAt });
  }

  saveOpening(state: ProjectUserState): Promise<void> {
    return this.upsertColumn(state, { lastOpenedAt: state.lastOpenedAt });
  }

  // The update branch writes one column only, so concurrent requests do not overwrite each other.
  private async upsertColumn(
    state: ProjectUserState,
    column: { favoritedAt: Date | null } | { lastOpenedAt: Date | null },
  ): Promise<void> {
    await this.prisma.db.projectUserState.upsert({
      where: {
        projectId_membershipId: { projectId: state.projectId, membershipId: state.membershipId },
      },
      create: {
        projectId: state.projectId,
        membershipId: state.membershipId,
        organizationId: await this.organizationIdOf(state.projectId),
        ...column,
      },
      update: column,
    });
  }

  private async organizationIdOf(projectId: string): Promise<string> {
    const project = await this.prisma.db.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { organizationId: true },
    });
    return project.organizationId;
  }
}
