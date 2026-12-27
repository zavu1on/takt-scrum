import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type ProjectKeyRef, ProjectRepository } from '../application/ports/project.repository.js';
import type { Project } from '../domain/project.js';
import { AlreadyProjectMemberError, ProjectKeyTakenError } from '../domain/projects.errors.js';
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

  async listKeys(projectIds: readonly string[]): Promise<ProjectKeyRef[]> {
    return this.prisma.db.project.findMany({
      where: { id: { in: [...projectIds] }, archivedAt: null },
      select: { id: true, key: true },
    });
  }

  async findByKeyForUpdate(organizationId: string, key: string): Promise<Project | null> {
    await this.prisma.db
      .$queryRaw`SELECT id FROM projects WHERE organization_id = ${organizationId}::uuid AND key = ${key} FOR UPDATE`;
    return this.findByKey(organizationId, key);
  }

  async findByIdForShare(organizationId: string, projectId: string): Promise<Project | null> {
    await this.prisma.db
      .$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
    const row = await this.prisma.db.project.findFirst({
      where: { id: projectId, organizationId },
      include: WITH_MEMBERS,
    });
    return row === null ? null : projectMapper.toDomain(row);
  }

  async findByMembershipsForUpdate(
    organizationId: string,
    membershipIds: string[],
  ): Promise<Project[]> {
    // Ordered locking keeps two departures from waiting for each other.
    await this.prisma.db
      .$queryRaw`SELECT id FROM projects WHERE organization_id = ${organizationId}::uuid ORDER BY id FOR UPDATE`;
    const rows = await this.prisma.db.project.findMany({
      where: { organizationId, members: { some: { membershipId: { in: membershipIds } } } },
      include: WITH_MEMBERS,
    });
    return rows.map((row) => projectMapper.toDomain(row));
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

  async save(project: Project): Promise<void> {
    try {
      await this.prisma.atomically(async () => {
        const db = this.prisma.db;
        const stored = await db.projectMember.findMany({
          where: { projectId: project.id },
          select: { id: true, membershipId: true, role: true, scrumRole: true },
        });
        const storedById = new Map(stored.map((row) => [row.id, row]));
        const keptIds = new Set(project.members.map((member) => member.id));
        const keptMembershipIds = new Set(project.members.map((member) => member.membershipId));

        // A stored row of a kept membership under another id was added by a parallel request.
        // It is not deleted: the insert below fails on the unique index instead.
        const removedIds = stored
          .filter((row) => !keptIds.has(row.id) && !keptMembershipIds.has(row.membershipId))
          .map((row) => row.id);
        if (removedIds.length > 0) {
          await db.projectMember.deleteMany({ where: { id: { in: removedIds } } });
        }
        for (const member of project.members) {
          const row = storedById.get(member.id);
          if (row === undefined) {
            await db.projectMember.create({ data: projectMapper.toMemberColumns(project, member) });
          } else if (row.role !== member.role || row.scrumRole !== member.scrumRole) {
            await db.projectMember.update({
              where: { id: member.id },
              data: { role: member.role, scrumRole: member.scrumRole },
            });
          }
        }
      });
    } catch (error) {
      if (isMembershipConflict(error)) {
        throw new AlreadyProjectMemberError('The membership is already a project member');
      }
      throw error;
    }
  }
}

function isMembershipConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('membership_id')
  );
}

function isKeyConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('key')
  );
}
