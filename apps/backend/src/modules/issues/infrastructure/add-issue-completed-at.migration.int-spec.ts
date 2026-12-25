import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';

const MIGRATIONS = fileURLToPath(new URL('../../../../prisma/migrations/', import.meta.url));

function migrationPath(): string {
  const name = readdirSync(MIGRATIONS).find((entry) => entry.endsWith('_add_issue_completed_at'));
  if (name === undefined) throw new Error('The migration add_issue_completed_at is missing');
  return `${MIGRATIONS}${name}/migration.sql`;
}

/** Splits the migration into statements and drops the one that adds the column. */
function backfillStatements(): string[] {
  return readFileSync(migrationPath(), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement !== '' && !/ADD COLUMN/i.test(statement));
}

describe('migration add_issue_completed_at', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('fills completed_at with updated_at for done issues and leaves other issues empty', async () => {
    const userId = newId();
    const organizationId = newId();
    const projectId = newId();
    const doneId = newId();
    const todoId = newId();
    const updatedAt = new Date('2026-03-02T09:00:00.000Z');
    await prisma.user.create({
      data: {
        id: userId,
        name: 'user',
        email: `user-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
    const row = (id: string, number: number, status: 'done' | 'todo') => ({
      id,
      organizationId,
      projectId,
      number,
      type: 'task' as const,
      title: `Issue ${number}`,
      status,
      priority: 'medium' as const,
      reporterId: userId,
      backlogRank: `i0000${number}`,
      statusChangedAt: new Date(),
    });

    const statements = backfillStatements();
    let completed: { done: Date | null; todo: Date | null } | undefined;
    await prisma
      .$transaction(async (tx) => {
        // The check of the migration would refuse the done row, so the test removes it first.
        await tx.$executeRawUnsafe(
          'ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_completed_at_matches_status',
        );
        await tx.issue.createMany({ data: [row(doneId, 1, 'done'), row(todoId, 2, 'todo')] });
        await tx.$executeRaw`UPDATE issues SET completed_at = NULL, updated_at = ${updatedAt} WHERE id IN (${doneId}::uuid, ${todoId}::uuid)`;
        for (const statement of statements) {
          await tx.$executeRawUnsafe(statement);
        }
        const done = await tx.issue.findUniqueOrThrow({ where: { id: doneId } });
        const todo = await tx.issue.findUniqueOrThrow({ where: { id: todoId } });
        completed = { done: done.completedAt, todo: todo.completedAt };
        // Roll back so the constraint and the rows stay as they were.
        throw new RollbackSignal();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackSignal)) throw error;
      });
    expect(completed).toEqual({ done: updatedAt, todo: null });
  });
});

class RollbackSignal extends Error {}
