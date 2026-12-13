import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ProjectRepository } from '../application/ports/project.repository.js';
import type { Project } from '../domain/project.js';
import { ProjectKeyTakenError } from '../domain/projects.errors.js';
import { projectMapper } from './project.mapper.js';

const WITH_MEMBERS = { members: { orderBy: { createdAt: 'asc' } } } as const;

@Injectable()
export class PrismaProjectRepository extends ProjectRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByKey(organizationId: string, key: string): Promise<Project | null> {
    const row = await this.prisma.db.project.findUnique({
      where: { organizationId_key: { organizationId, key } },
      include: WITH_MEMBERS,
    });
    return row === null ? null : projectMapper.toDomain(row);
  }

  async takenKeysStartingWith(organizationId: string, prefix: string): Promise<string[]> {
    const rows = await this.prisma.db.project.findMany({
      where: { organizationId, key: { startsWith: prefix } },
      select: { key: true },
    });
    return rows.map((row) => row.key);
  }

  async add(project: Project): Promise<void> {
    try {
      await this.prisma.atomically(async () => {
        const db = this.prisma.db;
        await db.project.create({
          data: {
            id: project.id,
            createdAt: project.createdAt,
            ...projectMapper.toProjectColumns(project),
          },
        });
        await db.projectMember.createMany({
          data: project.members.map((member) => projectMapper.toMemberColumns(project, member)),
        });
      });
    } catch (error) {
      if (isKeyConflict(error)) {
        throw new ProjectKeyTakenError(`Project key is taken: ${project.key.value}`);
      }
      throw error;
    }
  }
}

function isKeyConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('key')
  );
}
