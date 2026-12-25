import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { OrganizationRepository } from '../application/ports/organization.repository.js';
import type { Organization } from '../domain/organization.js';
import { SlugTakenError } from '../domain/organizations.errors.js';
import { organizationMapper } from './organization.mapper.js';

const WITH_MEMBERSHIPS = { memberships: { orderBy: { joinedAt: 'asc' } } } as const;

@Injectable()
export class PrismaOrganizationRepository extends OrganizationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Organization | null> {
    const row = await this.prisma.db.organization.findUnique({
      where: { id },
      include: WITH_MEMBERSHIPS,
    });
    return row === null ? null : organizationMapper.toDomain(row);
  }

  async findByIdForUpdate(id: string): Promise<Organization | null> {
    await this.prisma.db.$queryRaw`SELECT id FROM organizations WHERE id = ${id}::uuid FOR UPDATE`;
    return this.findById(id);
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const row = await this.prisma.db.organization.findUnique({
      where: { slug },
      include: WITH_MEMBERSHIPS,
    });
    return row === null ? null : organizationMapper.toDomain(row);
  }

  async findActiveByMember(userId: string): Promise<Organization[]> {
    const rows = await this.prisma.db.organization.findMany({
      where: { deletedAt: null, memberships: { some: { userId, status: 'active' } } },
      include: WITH_MEMBERSHIPS,
    });
    return rows.map((row) => organizationMapper.toDomain(row));
  }

  async findNotDeleted(ids: readonly string[]): Promise<Organization[]> {
    const rows = await this.prisma.db.organization.findMany({
      where: { id: { in: [...ids] }, deletedAt: null },
      include: WITH_MEMBERSHIPS,
    });
    return rows.map((row) => organizationMapper.toDomain(row));
  }

  async slugsStartingWith(prefix: string): Promise<string[]> {
    const rows = await this.prisma.db.organization.findMany({
      where: { slug: { startsWith: prefix } },
      select: { slug: true },
    });
    return rows.map((row) => row.slug);
  }

  async save(organization: Organization): Promise<void> {
    try {
      await this.prisma.atomically(async () => {
        const db = this.prisma.db;
        const columns = organizationMapper.toOrganizationColumns(organization);
        await db.organization.upsert({
          where: { id: organization.id },
          create: { id: organization.id, createdAt: organization.createdAt, ...columns },
          update: columns,
        });
        for (const member of organization.memberships) {
          const memberColumns = organizationMapper.toMembershipColumns(member);
          await db.membership.upsert({
            where: { id: member.id },
            create: { id: member.id, organizationId: organization.id, ...memberColumns },
            update: memberColumns,
          });
        }
      });
    } catch (error) {
      if (isSlugConflict(error)) {
        throw new SlugTakenError(`Slug is taken: ${organization.slug.value}`);
      }
      throw error;
    }
  }
}

function isSlugConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('slug')
  );
}
