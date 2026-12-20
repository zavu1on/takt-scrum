import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { IssueFields } from '../domain/issue-change.js';
import {
  IssueBlockedEvent,
  IssueCreatedEvent,
  IssueDeletedEvent,
  IssueEventContentChange,
  IssueEventEpicChange,
  IssueEventLabelsChange,
  IssueEventValueChange,
  IssueUnblockedEvent,
  IssueUpdatedEvent,
  type IssueEvent,
  type IssueEventBase,
  type IssueEventChange,
} from '../domain/issue-event.js';
import { anIssue } from '../testing/issue.factory.js';
import { PrismaIssueActivityLog } from './prisma-issue-activity.log.js';
import { PrismaIssueHistoryQuery } from './prisma-issue-history.query.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';

describe('PrismaIssueActivityLog and PrismaIssueHistoryQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let log: PrismaIssueActivityLog;
  let query: PrismaIssueHistoryQuery;
  let userId: string;
  let organizationId: string;
  let projectId: string;
  let counter = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    log = new PrismaIssueActivityLog(prisma);
    query = new PrismaIssueHistoryQuery(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Анна',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const anIssueRow = async () => {
    counter += 1;
    const issue = anIssue({
      id: newId(),
      organizationId,
      projectId,
      number: counter,
      rank: `i0000${counter}`,
      reporterId: userId,
    });
    await new PrismaIssueRepository(prisma).add(issue);
    return issue.id;
  };

  const base = (issueId: string, at: string, id = newId()): IssueEventBase => ({
    id,
    organizationId,
    projectId,
    issueId,
    actorId: userId,
    occurredAt: new Date(at),
  });

  const updated = (issueId: string, change: IssueEventChange, at = '2026-12-15T10:00:00Z') =>
    IssueUpdatedEvent.restore(base(issueId, at), change);

  it('saves and reads back every kind of event', async () => {
    const issueId = await anIssueRow();
    const epic = { id: newId(), key: 'TKT-1', title: 'Платежи' };
    const label = { id: newId(), name: 'Бэкенд', color: '#112233' };
    const events: IssueEvent[] = [
      IssueCreatedEvent.of(base(issueId, '2026-12-15T10:00:00Z')),
      updated(issueId, new IssueEventValueChange(IssueFields.Priority, 'medium', 'high')),
      updated(issueId, new IssueEventValueChange(IssueFields.StoryPoints, 3, null)),
      updated(issueId, new IssueEventValueChange(IssueFields.Assignee, newId(), null)),
      updated(issueId, new IssueEventEpicChange(null, epic)),
      updated(issueId, new IssueEventLabelsChange([label], [])),
      updated(issueId, new IssueEventContentChange(IssueFields.Description)),
      updated(issueId, new IssueEventContentChange(IssueFields.AcceptanceCriteria)),
    ];
    await log.append(events);

    expect(await query.listByIssue(issueId)).toEqual(
      events.toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    );
  });

  it('saves and reads back the events of blocking and deletion', async () => {
    const issueId = await anIssueRow();
    const blocking = { id: newId(), key: 'TKT-9', title: 'API' };
    const events: IssueEvent[] = [
      IssueBlockedEvent.of(base(issueId, '2026-12-15T10:00:00Z'), 'Ждём API', blocking),
      IssueBlockedEvent.of(base(issueId, '2026-12-15T10:01:00Z'), 'Ждём', null),
      IssueUnblockedEvent.of(base(issueId, '2026-12-15T10:02:00Z')),
      IssueDeletedEvent.of(base(issueId, '2026-12-15T10:03:00Z')),
    ];
    await log.append(events);

    expect(await query.listByIssue(issueId)).toEqual(
      events.toSorted((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1)),
    );
    const rows = await prisma.activityEvent.findMany({
      where: { issueId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((row) => [row.type, row.payload])).toEqual([
      ['issue_blocked', { reason: 'Ждём API', blockingIssue: blocking }],
      ['issue_blocked', { reason: 'Ждём', blockingIssue: null }],
      ['issue_unblocked', {}],
      ['issue_deleted', {}],
    ]);
  });

  it('throws on a stored block event with a malformed payload', async () => {
    const issueId = await anIssueRow();
    await prisma.activityEvent.create({
      data: {
        id: newId(),
        organizationId,
        projectId,
        issueId,
        actorId: userId,
        type: 'issue_blocked',
        payload: { reason: 5 },
        createdAt: new Date(),
      },
    });

    await expect(query.listByIssue(issueId)).rejects.toThrow('Invalid activity event');
  });

  it('lists the events of an issue by time and then by id', async () => {
    const issueId = await anIssueRow();
    const late = updated(
      issueId,
      new IssueEventContentChange(IssueFields.Description),
      '2026-12-15T12:00:00Z',
    );
    const [idA, idB] = [newId(), newId()].toSorted();
    const sameTimeB = IssueUpdatedEvent.restore(
      base(issueId, '2026-12-15T11:00:00Z', idB),
      new IssueEventContentChange(IssueFields.Description),
    );
    const sameTimeA = IssueUpdatedEvent.restore(
      base(issueId, '2026-12-15T11:00:00Z', idA),
      new IssueEventContentChange(IssueFields.Description),
    );
    await log.append([late, sameTimeB, sameTimeA]);

    const ids = (await query.listByIssue(issueId)).map((event) => event.id);

    expect(ids).toEqual([idA, idB, late.id]);
  });

  it('keeps the order of saving when the clock shows an earlier time for a later event', async () => {
    const issueId = await anIssueRow();
    // The clock stepped back. Ids stay increasing, because UUID v7 keeps its own state.
    const [smaller, larger] = [newId(), newId()].toSorted();
    const unitOfWork = new PrismaUnitOfWork(prisma);
    await unitOfWork.run(() =>
      log.append([IssueCreatedEvent.of(base(issueId, '2026-12-15T10:00:00.500Z', smaller))]),
    );
    await unitOfWork.run(() =>
      log.append([
        IssueUpdatedEvent.restore(
          base(issueId, '2026-12-15T09:59:59.500Z', larger),
          new IssueEventContentChange(IssueFields.Description),
        ),
      ]),
    );

    const ids = (await query.listByIssue(issueId)).map((event) => event.id);

    expect(ids).toEqual([smaller, larger]);
  });

  it('does not list the events of another issue', async () => {
    const issueId = await anIssueRow();
    const otherId = await anIssueRow();
    await log.append([IssueCreatedEvent.of(base(otherId, '2026-12-15T10:00:00Z'))]);

    expect(await query.listByIssue(issueId)).toEqual([]);
  });

  it('keeps no events when the unit of work rolls back', async () => {
    const issueId = await anIssueRow();
    const unitOfWork = new PrismaUnitOfWork(prisma);

    await expect(
      unitOfWork.run(async () => {
        await log.append([IssueCreatedEvent.of(base(issueId, '2026-12-15T10:00:00Z'))]);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await query.listByIssue(issueId)).toEqual([]);
  });

  it('throws on a stored event of an unknown type', async () => {
    const issueId = await anIssueRow();
    await prisma.activityEvent.create({
      data: {
        id: newId(),
        organizationId,
        projectId,
        issueId,
        actorId: userId,
        type: 'issue_exploded',
        payload: {},
        createdAt: new Date(),
      },
    });

    await expect(query.listByIssue(issueId)).rejects.toThrow('unknown type');
  });
});
