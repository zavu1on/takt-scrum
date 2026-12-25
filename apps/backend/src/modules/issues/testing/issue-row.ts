import type { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';

/**
 * Test helper for integration tests of other contexts: inserts a bare issue row of a project.
 * @returns the id of the issue
 */
export async function anIssueRow(
  prisma: PrismaService,
  project: { organizationId: string; projectId: string },
  number: number,
  options: { sprintId?: string | null; storyPoints?: number | null; deleted?: boolean } = {},
): Promise<string> {
  const reporterId = newId();
  await prisma.user.create({
    data: {
      id: reporterId,
      name: 'reporter',
      email: `reporter-${reporterId}@example.com`,
      emailVerified: true,
      timezone: 'UTC',
    },
  });
  const id = newId();
  await prisma.issue.create({
    data: {
      id,
      organizationId: project.organizationId,
      projectId: project.projectId,
      number,
      type: 'story',
      title: `Issue ${number}`,
      status: 'todo',
      priority: 'medium',
      storyPoints: options.storyPoints ?? null,
      reporterId,
      backlogRank: `i${String(number).padStart(5, '0')}`,
      statusChangedAt: new Date(),
      sprintId: options.sprintId ?? null,
      deletedAt: options.deleted === true ? new Date() : null,
    },
  });
  return id;
}
