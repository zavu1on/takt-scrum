import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';

const MIGRATIONS = fileURLToPath(new URL('../../../../prisma/migrations/', import.meta.url));

function migrationPath(): string {
  const name = readdirSync(MIGRATIONS).find((entry) =>
    entry.endsWith('_add_issue_status_changed_at'),
  );
  if (name === undefined) throw new Error('The migration add_issue_status_changed_at is missing');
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

describe('migration add_issue_status_changed_at', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('takes the last status change of the history, then the completion, then the creation time', async () => {
    const userId = newId();
    const organizationId = newId();
    const projectId = newId();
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
    const createdAt = new Date('2026-01-04T09:00:00.000Z');
    // Any later edit moves `updated_at`, so the backfill must not read it.
    const updatedAt = new Date('2026-01-09T18:00:00.000Z');
    const row = (
      number: number,
      status: 'backlog' | 'review' | 'done' | 'todo',
      completedAt: Date | null = null,
      deletedAt: Date | null = null,
    ) => ({
      id: newId(),
      organizationId,
      projectId,
      number,
      type: 'task' as const,
      title: `Issue ${number}`,
      status,
      priority: 'medium' as const,
      reporterId: userId,
      backlogRank: `i0000${number}`,
      createdAt,
      updatedAt,
      completedAt,
      deletedAt,
      statusChangedAt: createdAt,
    });
    const moved = row(1, 'review');
    const untouched = row(2, 'backlog');
    const done = row(3, 'done', new Date('2026-01-08T12:00:00.000Z'));
    const deleted = row(4, 'todo', null, new Date('2026-01-07T12:00:00.000Z'));
    const event = (issueId: string, field: 'status' | 'priority', at: string) => ({
      id: newId(),
      organizationId,
      projectId,
      issueId,
      actorId: userId,
      type: 'issue_updated' as const,
      payload: { field, from: 'a', to: 'b' },
      createdAt: new Date(at),
    });

    const statements = backfillStatements();
    let filled: Record<number, Date | null> = {};
    await prisma
      .$transaction(async (tx) => {
        await tx.issue.createMany({ data: [moved, untouched, done, deleted] });
        await tx.activityEvent.createMany({
          data: [
            event(moved.id, 'status', '2026-01-05T10:00:00.000Z'),
            event(moved.id, 'status', '2026-01-06T11:00:00.000Z'),
            event(moved.id, 'priority', '2026-01-07T10:00:00.000Z'),
            event(done.id, 'priority', '2026-01-09T10:00:00.000Z'),
            event(deleted.id, 'status', '2026-01-05T15:00:00.000Z'),
          ],
        });
        await tx.$executeRawUnsafe(
          'ALTER TABLE issues ALTER COLUMN status_changed_at DROP NOT NULL',
        );
        await tx.$executeRaw`UPDATE issues SET status_changed_at = NULL WHERE project_id = ${projectId}::uuid`;
        for (const statement of statements) {
          await tx.$executeRawUnsafe(statement);
        }
        const rows = await tx.$queryRaw<{ number: number; status_changed_at: Date | null }[]>`
          SELECT number, status_changed_at FROM issues WHERE project_id = ${projectId}::uuid`;
        filled = Object.fromEntries(rows.map((r) => [r.number, r.status_changed_at]));
        // Roll back so the column and the rows stay as they were.
        throw new RollbackSignal();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackSignal)) throw error;
      });

    expect(filled).toEqual({
      1: new Date('2026-01-06T11:00:00.000Z'),
      2: createdAt,
      3: new Date('2026-01-08T12:00:00.000Z'),
      4: new Date('2026-01-05T15:00:00.000Z'),
    });
  });
});

class RollbackSignal extends Error {}
