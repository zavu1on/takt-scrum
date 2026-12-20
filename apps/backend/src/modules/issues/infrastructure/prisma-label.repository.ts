import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { LabelRepository } from '../application/ports/label.repository.js';
import { LabelNameTakenError } from '../domain/issues.errors.js';
import { LabelColor } from '../domain/label-colors.js';
import { LabelName } from '../domain/label-name.js';
import { Label } from '../domain/label.js';

@Injectable()
export class PrismaLabelRepository extends LabelRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(label: Label): Promise<void> {
    try {
      await this.prisma.db.label.create({
        data: {
          id: label.id,
          organizationId: label.organizationId,
          projectId: label.projectId,
          name: label.name.value,
          nameKey: label.name.key,
          color: label.color,
        },
      });
    } catch (error) {
      if (isNameConflict(error)) {
        throw new LabelNameTakenError('The project already has a label with this name');
      }
      throw error;
    }
  }

  async listInProject(projectId: string): Promise<Label[]> {
    // The key is lower case already, and the ORM cannot set the collation of a sort.
    const rows = await this.prisma.db.$queryRaw<
      { id: string; organization_id: string; project_id: string; name: string; color: string }[]
    >`
      SELECT id, organization_id, project_id, name, color FROM labels
      WHERE project_id = ${projectId}::uuid
      ORDER BY name_key COLLATE "C", id`;
    return rows.map((row) =>
      Label.restore({
        id: row.id,
        organizationId: row.organization_id,
        projectId: row.project_id,
        name: LabelName.restore(row.name),
        // The column holds only names of the palette.
        color: LabelColor.restore(row.color),
      }),
    );
  }

  async findInProject(projectId: string, labelIds: readonly string[]): Promise<Label[]> {
    if (labelIds.length === 0) return [];
    const rows = await this.prisma.db.label.findMany({
      where: { projectId, id: { in: [...labelIds] } },
    });
    return rows.map((row) =>
      Label.restore({
        id: row.id,
        organizationId: row.organizationId,
        projectId: row.projectId,
        name: LabelName.restore(row.name),
        color: LabelColor.restore(row.color),
      }),
    );
  }

  countAll(projectId: string): Promise<number> {
    return this.prisma.db.label.count({ where: { projectId } });
  }
}

function isNameConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('name_key')
  );
}
