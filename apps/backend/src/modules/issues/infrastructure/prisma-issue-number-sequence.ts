import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { IssueNumberSequence } from '../application/ports/issue-number-sequence.js';

@Injectable()
export class PrismaIssueNumberSequence extends IssueNumberSequence {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** One statement takes the row lock of the counter, which it keeps until the transaction ends. */
  async next(organizationId: string, projectId: string): Promise<number> {
    const rows = await this.prisma.db.$queryRaw<{ last_number: number }[]>`
      INSERT INTO issue_counters (project_id, organization_id, last_number)
      VALUES (${projectId}::uuid, ${organizationId}::uuid, 1)
      ON CONFLICT (project_id)
      DO UPDATE SET last_number = issue_counters.last_number + 1
      RETURNING last_number`;
    return rows[0]!.last_number;
  }
}
